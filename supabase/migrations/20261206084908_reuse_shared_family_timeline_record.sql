begin;

create or replace function public.attach_family_record_to_timeline(
  input_id uuid,input_family uuid,input_person uuid,input_fact uuid,input_profile_event text,
  input_asset uuid,input_adjustment uuid,input_caption text
) returns public.family_timeline_photos
language plpgsql security definer set search_path='' as $$
declare
  result public.family_timeline_photos;
  asset public.family_record_assets;
  file_size integer;
  version_id uuid;
begin
  if auth.uid() is null or not family_private.record_shelf_person(input_family,input_person)
    or ((input_fact is null)=(input_profile_event is null))
    or (input_fact is null and not exists (
      select from public.families f where f.id=input_family and f.owner_user_id=auth.uid()
    ))
    or (input_fact is not null and not exists (
      select from public.family_person_profile_facts f
      join public.families tree on tree.id=f.family_id
      where f.id=input_fact and f.family_id=input_family and f.person_id=input_person and f.removed_at is null
        and (case when f.collaborative then f.created_by=auth.uid() else tree.owner_user_id=auth.uid() end)
    )) then raise insufficient_privilege; end if;

  select p.* into result from public.family_timeline_photos p where p.id=input_id for update;
  if found then
    if result.created_by is distinct from auth.uid() or result.family_id is distinct from input_family
      or result.person_id is distinct from input_person or result.fact_id is distinct from input_fact
      or result.profile_event is distinct from input_profile_event or result.record_asset_id is distinct from input_asset then
      raise insufficient_privilege;
    end if;
    version_id=result.record_adjustment_id;
  end if;
  select a.* into asset from family_private.read_family_record_context(input_person,input_asset) a
    where a.family_id=input_family and a.id=input_asset;
  if not found then raise insufficient_privilege; end if;
  if result.id is null then
    if input_adjustment is not null and input_adjustment is distinct from asset.adjustment_id then raise insufficient_privilege; end if;
    version_id=asset.adjustment_id;
  end if;
  select (o.metadata->>'size')::integer into file_size from storage.objects o
  where o.bucket_id='family-record-media'
    and o.name=public.family_record_media_path(asset.owner_user_id,asset.id,version_id);
  if file_size is null then raise insufficient_privilege; end if;
  if result.id is null then
    insert into public.family_timeline_photos(
      id,family_id,person_id,fact_id,profile_event,created_by,caption,size_bytes,asset_type,
      record_asset_id,record_adjustment_id
    ) values(input_id,input_family,input_person,input_fact,input_profile_event,auth.uid(),
      btrim(coalesce(input_caption,'')),file_size,asset.asset_type,asset.id,version_id);
  end if;
  update public.family_timeline_photos p set ready=true,caption=btrim(coalesce(input_caption,''))
  where p.id=input_id returning p.* into result;
  return result;
end;
$$;

create function public.resolve_family_timeline_record(input_media uuid)
returns text language sql stable security definer set search_path='' as $$
  select o.name from public.family_timeline_photos p
  join lateral family_private.read_family_record_context(p.person_id,p.record_asset_id) a
    on a.id=p.record_asset_id and a.family_id=p.family_id
  join storage.objects o on o.bucket_id='family-record-media'
    and o.name=public.family_record_media_path(a.owner_user_id,a.id,p.record_adjustment_id)
  where p.id=input_media and p.ready and p.created_by=auth.uid()
    and public.family_place_access_allowed()
    and family_private.family_collaborative_timeline_attachment_allows(p.fact_id);
$$;

revoke all on function public.resolve_family_timeline_record(uuid) from public,anon,authenticated;
grant execute on function public.resolve_family_timeline_record(uuid) to authenticated;

create or replace function public.resolve_family_timeline_attachment(input_media uuid)
returns table(bucket text,path text) language sql stable security invoker set search_path='' as $$
  select 'family-timeline-photos'::text,p.storage_path from public.family_timeline_photos p
  where p.id=input_media and p.ready and p.record_asset_id is null and public.family_place_access_allowed()
    and not public.family_media_retired('family-timeline-photos',p.storage_path)
    and public.family_storage_access('family-timeline-photos',p.storage_path,false)
    and public.experience_storage_allowed('family-timeline-photos',p.storage_path,false)
    and public.book_milestone_storage_allowed('family-timeline-photos',p.storage_path,false)
  union all
  select 'family-record-media'::text,r.path
  from public.resolve_family_timeline_record(input_media) as r(path) where r.path is not null;
$$;

commit;
