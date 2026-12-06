begin;

-- Reuse in a living record remains a reference. The creator may separately
-- authorize copying a photo into the independent finished BOOK.
alter table public.family_record_assets add column book_reuse_allowed boolean not null default false;

create function public.set_family_record_book_reuse(input_asset uuid,input_allowed boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.family_record_assets a set book_reuse_allowed=input_allowed
  where a.id=input_asset and a.owner_user_id=auth.uid() and a.ready
    and a.asset_type='photo' and family_private.record_shelf_member(a.family_id);
  if not found then raise insufficient_privilege; end if;
end;
$$;

create function public.family_record_book_use_options(input_person uuid)
returns setof uuid language sql stable security definer set search_path='' as $$
  select a.id from family_private.read_family_record_context(input_person) a
  where a.asset_type='photo' and (a.owner_user_id=auth.uid() or a.book_reuse_allowed);
$$;

create function public.family_record_context_allows(input_person uuid,input_asset uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select input_asset is not null and exists(
    select from family_private.read_family_record_context(input_person,input_asset)
  );
$$;

alter policy family_free_story_record_source_guard on public.family_free_story_media
  using (record_asset_id is null or exists (
    select from public.family_free_stories s where s.id=story_id
      and public.family_record_context_allows(s.person_id,record_asset_id)
  ));
alter policy family_ring_story_record_source_guard on public.family_ring_story_media
  using (record_asset_id is null or public.family_record_context_allows(person_id,record_asset_id));
alter policy timeline_record_creator_only on public.family_timeline_photos
  using (record_asset_id is null or (
    created_by=auth.uid() and public.family_record_context_allows(person_id,record_asset_id)
  ));

revoke all on function public.set_family_record_book_reuse(uuid,boolean),
  public.family_record_book_use_options(uuid),public.family_record_context_allows(uuid,uuid) from public,anon,authenticated;
grant execute on function public.set_family_record_book_reuse(uuid,boolean),
  public.family_record_book_use_options(uuid),public.family_record_context_allows(uuid,uuid) to authenticated;

create or replace function public.attach_family_record_to_ring(input_kind text,input_story uuid,input_assets uuid[])
returns void language plpgsql security definer set search_path='' as $$
declare target_person uuid; target_family uuid; photo record;
begin
  if auth.uid() is null or coalesce(cardinality(input_assets),0) not between 1 and 3 then
    raise exception '添える写真を選んでください' using errcode='22023';
  end if;
  if input_kind='free' then
    select s.person_id,s.family_id into target_person,target_family
    from public.family_free_stories s where s.id=input_story and public.family_free_story_can_write(s.id);
  elsif input_kind='book' then
    select a.subject_person_id,p.family_id into target_person,target_family from public.answers a
    join public.book_projects p on p.id=a.book_project_id and p.subject_person_id=a.subject_person_id
    where a.id=input_story and public.family_ring_book_editor_allowed(a.id)
      and family_private.family_ring_completed_book_available(a.id,p.id);
  end if;
  if target_family is null or not family_private.record_shelf_person(target_family,target_person) then
    raise exception 'この語りを編集できません' using errcode='42501';
  end if;

  for photo in select chosen.id,a.adjustment_id,o.id as object_id
    from (select distinct unnest(input_assets) as id) chosen
    left join lateral family_private.read_family_record_context(target_person,chosen.id) a
      on a.asset_type='photo' and a.family_id=target_family
    left join storage.objects o on o.bucket_id='family-record-media'
      and o.name=public.family_record_media_path(a.owner_user_id,a.id,a.adjustment_id)
    order by chosen.id
  loop
    if photo.object_id is null then raise exception 'この写真を添付できません' using errcode='42501'; end if;
    if input_kind='free' then
      if exists(select 1 from public.family_free_story_media m where m.story_id=input_story and m.record_asset_id=photo.id)
        then continue; end if;
      insert into public.family_free_story_media(story_id,asset_type,storage_path,uploaded_by,record_asset_id,record_adjustment_id)
        values(input_story,'photo','record-ref/'||gen_random_uuid()::text,auth.uid(),photo.id,photo.adjustment_id)
        on conflict(story_id,record_asset_id) where record_asset_id is not null do nothing;
    else
      if exists(select 1 from public.family_ring_story_media m where m.answer_id=input_story and m.record_asset_id=photo.id)
        then continue; end if;
      insert into public.family_ring_story_media(answer_id,person_id,asset_type,storage_path,uploaded_by,record_asset_id,record_adjustment_id)
        values(input_story,target_person,'photo','record-ref/'||gen_random_uuid()::text,auth.uid(),photo.id,photo.adjustment_id)
        on conflict(answer_id,record_asset_id) where record_asset_id is not null do nothing;
    end if;
  end loop;
end;
$$;

create or replace function public.resolve_family_ring_record(input_kind text,input_media uuid)
returns table(bucket text,path text) language sql stable security definer set search_path='' as $$
  select 'family-record-media',o.name from (
    select m.record_asset_id,m.record_adjustment_id,s.family_id,s.person_id
    from public.family_free_story_media m join public.family_free_stories s on s.id=m.story_id
    where input_kind='free' and m.id=input_media and public.family_free_story_can_read(s.id)
    union all
    select m.record_asset_id,m.record_adjustment_id,p.family_id,m.person_id
    from public.family_ring_story_media m join public.persons p on p.id=m.person_id
    where input_kind='book' and m.id=input_media and public.family_ring_can_read_answer(m.answer_id)
  ) attached
  join lateral family_private.read_family_record_context(attached.person_id,attached.record_asset_id) a
    on a.id=attached.record_asset_id and a.family_id=attached.family_id
  join storage.objects o on o.bucket_id='family-record-media'
    and o.name=public.family_record_media_path(a.owner_user_id,a.id,attached.record_adjustment_id)
  ;
$$;

create or replace function public.add_book_record_photo(input_answer uuid,input_asset uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare project public.book_projects; asset public.family_record_assets; new_id uuid;
begin
  select p.* into project from public.answers a join public.book_projects p on p.id=a.book_project_id
    where a.id=input_answer and p.purchased_edition_v2 in ('standard','premium')
      and p.subject_person_id=a.subject_person_id for update of p;
  if not found or not family_private.can_edit_book_record_photos(project.id,auth.uid())
    or not public.book_answer_can_be_included(input_answer)
    or not family_private.record_shelf_person(project.family_id,project.subject_person_id) then
    raise insufficient_privilege;
  end if;
  select a.* into asset from family_private.read_family_record_context(project.subject_person_id,input_asset) a
    where a.asset_type='photo' and (a.owner_user_id=auth.uid() or a.book_reuse_allowed);
  if not found then raise insufficient_privilege; end if;
  select r.id into new_id from family_private.book_record_photos r
    where r.answer_id=input_answer and r.asset_id=input_asset;
  if found then return new_id; end if;
  if (select count(*) from public.media_assets m where m.answer_id=input_answer and m.asset_type='photo')
    +(select count(*) from family_private.book_record_photos r where r.answer_id=input_answer)>=3 then
    raise exception '語りに添えられる写真は3枚までです';
  end if;
  insert into family_private.book_record_photos(answer_id,book_project_id,person_id,asset_id,adjustment_id,added_by,caption)
    values(input_answer,project.id,project.subject_person_id,asset.id,asset.adjustment_id,auth.uid(),asset.caption)
    on conflict(answer_id,asset_id) do nothing returning id into new_id;
  if new_id is null then
    select r.id into new_id from family_private.book_record_photos r where r.answer_id=input_answer and r.asset_id=input_asset;
  end if;
  return new_id;
end;
$$;

create or replace function family_private.book_record_photo_source(input_reference uuid)
returns text language sql stable set search_path='' as $$
  select o.name from family_private.book_record_photos r
  join lateral family_private.read_family_record_context(r.person_id,r.asset_id) a on r.asset_id=a.id
  join storage.objects o on o.bucket_id='family-record-media'
    and o.name=public.family_record_media_path(a.owner_user_id,a.id,r.adjustment_id)
  where r.id=input_reference and a.asset_type='photo'
    and (a.owner_user_id=r.added_by or a.book_reuse_allowed);
$$;

create or replace function family_private.book_record_freeze_source_available(input_reference uuid,input_actor uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(
    select from family_private.book_record_photos r
    join public.family_record_assets a on a.id=r.asset_id and a.ready
    join public.family_record_people link on link.record_id=a.id and link.person_id=r.person_id
    join storage.objects source on source.bucket_id='family-record-media'
      and source.name=public.family_record_media_path(a.owner_user_id,a.id,r.adjustment_id)
    left join family_private.record_asset_scopes asset on asset.asset_id=a.id
    left join family_private.person_record_scopes page on page.person_id=r.person_id
    where r.id=input_reference and (a.owner_user_id=r.added_by or a.book_reuse_allowed)
      and family_private.tree_member(a.family_id,input_actor)
      and (a.owner_user_id=input_actor or asset.scope='tree' or (asset.scope='group' and exists(
        select from family_private.sharing_group_members m
          join family_private.sharing_groups g on g.id=m.group_id and g.family_id=a.family_id
          where m.user_id=input_actor and m.group_id=any(asset.group_ids)
      )))
      and (coalesce(page.scope,'tree')='tree' or exists(
        select from public.user_person_links l where l.person_id=r.person_id and l.user_id=input_actor and l.role='self'
      ) or (page.scope='group' and exists(
        select from family_private.sharing_group_members m
          join family_private.sharing_groups g on g.id=m.group_id and g.family_id=a.family_id
          where m.user_id=input_actor and m.group_id=any(page.group_ids)
      )))
  );
$$;

commit;
