begin;

alter table public.family_free_story_media
 add column record_asset_id uuid references public.family_record_assets(id) on delete restrict,
 add column record_adjustment_id uuid;
alter table public.family_ring_story_media
 add column record_asset_id uuid references public.family_record_assets(id) on delete restrict,
 add column record_adjustment_id uuid;
create unique index family_free_story_record_once on public.family_free_story_media(story_id,record_asset_id) where record_asset_id is not null;
create unique index family_ring_story_record_once on public.family_ring_story_media(answer_id,record_asset_id) where record_asset_id is not null;
create index family_free_story_record_asset on public.family_free_story_media(record_asset_id) where record_asset_id is not null;
create index family_ring_story_record_asset on public.family_ring_story_media(record_asset_id) where record_asset_id is not null;

create function public.family_story_record_source_allowed(input_asset uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(
   select 1 from public.family_record_assets a
   left join family_private.record_asset_scopes s on s.asset_id=a.id
   where a.id=input_asset and a.ready and family_private.record_shelf_member(a.family_id)
   and (a.owner_user_id=auth.uid()
    or family_private.family_record_scope_allows(a.family_id,coalesce(s.scope,'private'),s.group_ids))
 );
$$;

-- Apply the source audience even when legacy policies allow reading the story.
create policy family_free_story_record_source_guard on public.family_free_story_media as restrictive
 for select to authenticated using(record_asset_id is null or public.family_story_record_source_allowed(record_asset_id));
create policy family_ring_story_record_source_guard on public.family_ring_story_media as restrictive
 for select to authenticated using(record_asset_id is null or public.family_story_record_source_allowed(record_asset_id));

create function public.attach_family_record_to_ring(input_kind text,input_story uuid,input_assets uuid[])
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
    left join public.family_record_assets a on a.id=chosen.id and a.ready and a.asset_type='photo'
      and a.family_id=target_family and a.owner_user_id=auth.uid()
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

create function public.resolve_family_ring_record(input_kind text,input_media uuid)
returns table(bucket text,path text) language sql stable security definer set search_path='' as $$
  select 'family-record-media',o.name from (
    select m.record_asset_id,m.record_adjustment_id,s.family_id
    from public.family_free_story_media m join public.family_free_stories s on s.id=m.story_id
    where input_kind='free' and m.id=input_media and public.family_free_story_can_read(s.id)
    union all
    select m.record_asset_id,m.record_adjustment_id,p.family_id
    from public.family_ring_story_media m join public.persons p on p.id=m.person_id
    where input_kind='book' and m.id=input_media and public.family_ring_can_read_answer(m.answer_id)
  ) attached
  join public.family_record_assets a on a.id=attached.record_asset_id and a.family_id=attached.family_id and a.ready
  join storage.objects o on o.bucket_id='family-record-media'
    and o.name=public.family_record_media_path(a.owner_user_id,a.id,attached.record_adjustment_id)
  where public.family_story_record_source_allowed(a.id);
$$;

revoke all on function public.family_story_record_source_allowed(uuid),
 public.attach_family_record_to_ring(text,uuid,uuid[]),public.resolve_family_ring_record(text,uuid)
 from public,anon,authenticated;
grant execute on function public.family_story_record_source_allowed(uuid),
 public.attach_family_record_to_ring(text,uuid,uuid[]),public.resolve_family_ring_record(text,uuid) to authenticated;

commit;
