begin;

-- Only retired originals with no readers or BOOK references are purgeable.
-- An archived asset cannot be reattached through the ordinary family API.
create function family_private.family_storage_unreferenced_record(input_asset uuid)
returns boolean language sql stable set search_path='' as $$
  select not exists(select from family_private.book_record_photos b where b.asset_id=input_asset)
    and not exists(select from public.family_timeline_photos t where t.record_asset_id=input_asset)
    and not exists(select from public.family_free_story_media m where m.record_asset_id=input_asset)
    and not exists(select from public.family_ring_story_media m where m.record_asset_id=input_asset);
$$;

create function public.family_storage_retired_record_paths(input_asset uuid,input_actor uuid)
returns setof text language sql stable security definer set search_path='' as $$
  select o.name from public.family_record_assets a
  join storage.objects o on o.bucket_id='family-record-media' and o.name like (a.owner_user_id::text||'/'||a.id::text||'/%')
  where a.id=input_asset and a.owner_user_id=input_actor
    and a.removed_at is not null and family_private.tree_member(a.family_id,input_actor)
    and family_private.family_storage_unreferenced_record(a.id);
$$;

create function public.family_storage_cleanup_candidates()
returns table(bucket text,path text) language sql stable security definer set search_path='' as $$
  select o.bucket_id,o.name from storage.objects o
  left join public.family_record_assets a on o.bucket_id='family-record-media' and split_part(o.name,'/',2)=a.id::text
  left join public.family_timeline_photos t on o.bucket_id='family-timeline-photos' and t.storage_path=o.name
  left join family_private.family_storage_objects charged on charged.object_id=o.id
  where o.bucket_id in ('family-record-media','family-person-portraits','family-timeline-photos',
    'family-free-media','family-ring-media','audio','photos') and o.updated_at<now()-interval '7 days'
    and case
      when o.bucket_id='family-record-media' then
        (a.id is null or (not a.ready and coalesce(a.removed_at,a.created_at)<now()-interval '7 days'))
        and (a.id is null or family_private.family_storage_unreferenced_record(a.id))
      when o.bucket_id='family-person-portraits' then
        not exists(select from public.persons p
          where p.portrait_storage_path=o.name or p.portrait_source_storage_path=o.name)
        and not exists(select from family_private.profile_edit_drafts d
          where d.patch->>'portrait_storage_path'=o.name or d.patch->>'portrait_source_storage_path'=o.name)
      when o.bucket_id='family-timeline-photos' then t.id is null or not t.ready
      when o.bucket_id='family-ring-media' then
        not exists(select from public.family_ring_story_media m where m.storage_path=o.name)
        and not exists(select from public.media_assets m where m.storage_path=o.name)
      when o.bucket_id='family-free-media' then
        not exists(select from public.family_free_story_media m where m.storage_bucket=o.bucket_id and m.storage_path=o.name)
      when o.bucket_id in ('audio','photos') then charged.object_id is not null
        and not exists(select from public.family_free_story_media m where m.storage_bucket=o.bucket_id and m.storage_path=o.name)
        and not exists(select from public.media_assets m where m.storage_path=o.name)
      else false end
  order by o.created_at,o.id limit 100;
$$;

revoke all on function family_private.family_storage_unreferenced_record(uuid),
  public.family_storage_retired_record_paths(uuid,uuid),public.family_storage_cleanup_candidates()
  from public,anon,authenticated;
grant execute on function public.family_storage_retired_record_paths(uuid,uuid),public.family_storage_cleanup_candidates()
  to service_role;

commit;
