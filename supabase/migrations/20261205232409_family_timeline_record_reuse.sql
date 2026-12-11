begin;

alter table public.family_timeline_photos
  add column record_asset_id uuid references public.family_record_assets(id) on delete restrict,
  add column record_adjustment_id uuid,
  add constraint timeline_record_adjustment_requires_asset
    check (record_adjustment_id is null or record_asset_id is not null);
create index timeline_record_asset_idx on public.family_timeline_photos(record_asset_id)
  where record_asset_id is not null;
grant insert(record_asset_id,record_adjustment_id) on public.family_timeline_photos to authenticated;

-- The virtual attachment keeps a frozen reference to the selected version.
create function public.family_record_media_path(input_owner uuid, input_asset uuid, input_adjustment uuid)
returns text language sql immutable security invoker set search_path='' as $$
  select input_owner::text || '/' || input_asset::text || '/' ||
    case when input_adjustment is null then 'original' else 'adjusted-' || input_adjustment::text end;
$$;
revoke all on function public.family_record_media_path(uuid,uuid,uuid) from public,anon;
grant execute on function public.family_record_media_path(uuid,uuid,uuid) to authenticated;

-- Existing audience policies can grant access to uploaded attachments. A
-- reference to a private record remains creator-only regardless of audiences.
create policy timeline_record_creator_only on public.family_timeline_photos
  as restrictive for select to authenticated using (
    record_asset_id is null or created_by = (select auth.uid())
  );

alter policy family_timeline_photos_owner on public.family_timeline_photos
  with check (
    created_by=(select auth.uid()) and (select public.family_place_access_allowed())
    and exists (
      select 1 from public.persons p join public.families f on f.id=p.family_id
      where p.id=family_timeline_photos.person_id and f.id=family_timeline_photos.family_id
        and f.owner_user_id=(select auth.uid())
    )
    and (fact_id is null or exists (
      select 1 from public.family_person_profile_facts f
      where f.id=family_timeline_photos.fact_id and f.person_id=family_timeline_photos.person_id
        and f.family_id=family_timeline_photos.family_id
    ))
    and case when record_asset_id is null then (
      not ready or exists (
        select 1 from storage.objects o where o.bucket_id='family-timeline-photos'
          and o.name=family_timeline_photos.storage_path
      )
    ) else exists (
      select 1 from public.family_record_assets a
      join storage.objects o on o.bucket_id='family-record-media'
        and o.name=public.family_record_media_path(a.owner_user_id,a.id,family_timeline_photos.record_adjustment_id)
      where a.id=family_timeline_photos.record_asset_id and a.ready
        and a.owner_user_id=(select auth.uid()) and a.family_id=family_timeline_photos.family_id
        and a.asset_type=family_timeline_photos.asset_type
        and (o.metadata->>'size')::integer=family_timeline_photos.size_bytes
    ) end
  );

create function public.attach_family_record_to_timeline(
  input_id uuid,input_family uuid,input_person uuid,input_fact uuid,input_profile_event text,
  input_asset uuid,input_adjustment uuid,input_caption text
) returns public.family_timeline_photos language plpgsql security invoker set search_path='' as $$
declare
  result public.family_timeline_photos;
begin
  insert into public.family_timeline_photos(
    id,family_id,person_id,fact_id,profile_event,created_by,caption,size_bytes,asset_type,
    record_asset_id,record_adjustment_id
  )
  select input_id,input_family,input_person,input_fact,input_profile_event,auth.uid(),
    btrim(coalesce(input_caption,'')),(o.metadata->>'size')::integer,a.asset_type,a.id,input_adjustment
  from public.family_record_assets a
  join storage.objects o on o.bucket_id='family-record-media'
    and o.name=public.family_record_media_path(a.owner_user_id,a.id,input_adjustment)
  where a.id=input_asset and a.family_id=input_family and a.ready and a.owner_user_id=auth.uid()
  on conflict (id) do nothing;

  update public.family_timeline_photos p set ready=true,caption=btrim(coalesce(input_caption,''))
  where p.id=input_id and p.created_by=auth.uid() and p.family_id=input_family and p.person_id=input_person
    and p.fact_id is not distinct from input_fact and p.profile_event is not distinct from input_profile_event
    and p.record_asset_id=input_asset and p.record_adjustment_id is not distinct from input_adjustment
  returning p.* into result;
  if not found then
    raise exception '記録を添付できません' using errcode='42501';
  end if;
  return result;
end;
$$;
revoke all on function public.attach_family_record_to_timeline(uuid,uuid,uuid,uuid,text,uuid,uuid,text) from public,anon;
grant execute on function public.attach_family_record_to_timeline(uuid,uuid,uuid,uuid,text,uuid,uuid,text) to authenticated;

create or replace function public.resolve_family_timeline_attachment(input_media uuid)
returns table(bucket text,path text) language sql stable security invoker set search_path='' as $$
  select 'family-timeline-photos'::text,p.storage_path from public.family_timeline_photos p
  where p.id=input_media and p.ready and p.record_asset_id is null and public.family_place_access_allowed()
    and not public.family_media_retired('family-timeline-photos',p.storage_path)
    and public.family_storage_access('family-timeline-photos',p.storage_path,false)
    and public.experience_storage_allowed('family-timeline-photos',p.storage_path,false)
    and public.book_milestone_storage_allowed('family-timeline-photos',p.storage_path,false)
  union all
  select 'family-record-media'::text,o.name
  from public.family_timeline_photos p
  join public.family_record_assets a on a.id=p.record_asset_id and a.family_id=p.family_id
    and a.owner_user_id=p.created_by and a.ready
  join storage.objects o on o.bucket_id='family-record-media'
    and o.name=public.family_record_media_path(a.owner_user_id,a.id,p.record_adjustment_id)
  where p.id=input_media and p.ready and p.created_by=auth.uid() and public.family_place_access_allowed();
$$;

commit;
