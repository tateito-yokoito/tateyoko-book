begin;

create function public.book_record_photos_for_freeze(input_project uuid,input_revision integer)
returns table(id uuid,source_path text,frozen_path text)
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.can_charge_book_completion(input_project,auth.uid())
    or not public.experience_data_allowed(input_project,true) then raise insufficient_privilege; end if;
  if not exists(select from public.book_work_manifests w where w.book_project_id=input_project
    and w.revision=input_revision and w.confirmed_at is null) then raise exception '紙面を再確認してください'; end if;
  return query select r.id,family_private.book_record_photo_source(r.id),
    'book-record-snapshot/'||input_project::text||'/'||auth.uid()::text||'/'||input_revision::text||'/'||r.id::text||'.jpg'
  from family_private.book_record_photos r
  join public.book_work_manifests w on w.book_project_id=r.book_project_id and r.answer_id=any(w.answer_ids)
  where r.book_project_id=input_project and public.book_answer_can_be_included(r.answer_id);
end;
$$;

create function family_private.book_record_freeze_source_available(input_reference uuid,input_actor uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(
    select from family_private.book_record_photos r
    join public.family_record_assets a on a.id=r.asset_id and a.ready
    join public.family_record_people link on link.record_id=a.id and link.person_id=r.person_id
    join storage.objects source on source.bucket_id='family-record-media'
      and source.name=public.family_record_media_path(a.owner_user_id,a.id,r.adjustment_id)
    left join family_private.record_asset_scopes asset on asset.asset_id=a.id
    left join family_private.person_record_scopes page on page.person_id=r.person_id
    where r.id=input_reference and family_private.tree_member(a.family_id,input_actor)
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

-- These bytes can only be delivered by the publication or confirmed snapshot.
create policy book_record_snapshots_no_client_writes on storage.objects as restrictive for all to public
  using (bucket_id<>'photos' or name not like 'book-record-snapshot/%')
  with check (bucket_id<>'photos' or name not like 'book-record-snapshot/%');

-- Copies have reserved, immutable IDs and are attached only to the selected
-- order snapshot. The source object is never repointed or patched.
create function family_private.freeze_selected_book_record_photos()
returns trigger language plpgsql security definer set search_path='' as $$
declare extra jsonb; actor uuid;
begin
  if exists(select from public.book_work_manifests w where w.id=new.work_manifest_id and w.confirmed_at is not null) then return new; end if;
  select o.purchaser_user_id into actor from public.commerce_orders o where o.id=new.order_id;
  if exists(
    select from family_private.book_record_photos r join public.book_work_manifests w
      on w.id=new.work_manifest_id and w.book_project_id=r.book_project_id and r.answer_id=any(w.answer_ids)
    where not family_private.book_record_freeze_source_available(r.id,actor) or not exists(
      select from storage.objects o where o.bucket_id='photos'
        and o.name='book-record-snapshot/'||r.book_project_id::text||'/'||actor::text||'/'||new.work_revision::text||'/'||r.id::text||'.jpg'
    )
  ) then raise exception '記録から添えた写真を確認してから、もう一度お試しください'; end if;
  select jsonb_agg(jsonb_build_object('id',r.id,'answer_id',r.answer_id,'book_project_id',r.book_project_id,
    'asset_type','photo','created_at',r.created_at,
    'storage_path','book-record-snapshot/'||r.book_project_id::text||'/'||actor::text||'/'||new.work_revision::text||'/'||r.id::text||'.jpg',
    'meta_json',jsonb_build_object('caption',r.caption)) order by r.created_at,r.id)
  into extra from family_private.book_record_photos r join public.book_work_manifests w
    on w.id=new.work_manifest_id and w.book_project_id=r.book_project_id and r.answer_id=any(w.answer_ids);
  if extra is not null then
    new.snapshot=jsonb_set(new.snapshot,'{media}',coalesce(new.snapshot->'media','[]')||extra);
    new.source_sha256=encode(extensions.digest(new.snapshot::text,'sha256'),'hex');
  end if;
  return new;
end;
$$;
create trigger freeze_book_record_photos before insert on public.book_order_work_snapshots
for each row execute function family_private.freeze_selected_book_record_photos();

create function family_private.require_confirmed_book_record_photos()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.confirmed_at is null and new.confirmed_at is not null and exists(
    select from family_private.book_record_photos r where r.book_project_id=new.book_project_id
      and r.answer_id=any(new.answer_ids)
      and not exists(select from jsonb_array_elements(new.snapshot->'media') m
        where m->>'id'=r.id::text and m->>'storage_path' like 'book-record-snapshot/'||r.book_project_id::text||'/%')
  ) then raise exception '記録から添えた写真が固定されていません'; end if;
  return new;
end;
$$;
create trigger require_confirmed_book_record_photos before update of confirmed_at on public.book_work_manifests
for each row execute function family_private.require_confirmed_book_record_photos();

create function public.resolve_frozen_book_record_photo(input_project uuid,input_path text)
returns boolean language sql stable security definer set search_path='' as $$
  select public.can_charge_book_completion(input_project,auth.uid())
    and public.experience_data_allowed(input_project,false)
    and input_path like 'book-record-snapshot/'||input_project::text||'/%'
    and exists(select from public.book_work_manifests w
      cross join lateral jsonb_array_elements(w.snapshot->'media') m
      where w.book_project_id=input_project and w.confirmed_at is not null and m->>'storage_path'=input_path);
$$;

revoke all on function family_private.freeze_selected_book_record_photos(),family_private.book_record_freeze_source_available(uuid,uuid),
  family_private.require_confirmed_book_record_photos(),public.book_record_photos_for_freeze(uuid,integer),
  public.resolve_frozen_book_record_photo(uuid,text) from public,anon,authenticated;
grant execute on function public.book_record_photos_for_freeze(uuid,integer),public.resolve_frozen_book_record_photo(uuid,text) to authenticated;
commit;
