begin;

-- Both the new editor and legacy audience RPCs must honor the event author's choice.
create function family_private.protect_collaborative_fact_audience()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and exists (
    select from public.family_person_profile_facts f
    where f.id=new.fact_id and f.collaborative and f.created_by is distinct from auth.uid()
  ) then raise insufficient_privilege; end if;
  return new;
end;
$$;
revoke all on function family_private.protect_collaborative_fact_audience() from public,anon,authenticated;
create trigger protect_collaborative_fact_audience before insert or update on family_private.record_audiences
for each row execute function family_private.protect_collaborative_fact_audience();

alter policy family_timeline_photos_owner on public.family_timeline_photos
  with check (
    created_by=(select auth.uid()) and (select public.family_place_access_allowed())
    and (
      exists (
        select 1 from public.persons p join public.families f on f.id=p.family_id
        where p.id=family_timeline_photos.person_id and f.id=family_timeline_photos.family_id
          and f.owner_user_id=(select auth.uid())
      ) or exists (
        select 1 from public.family_person_profile_facts f
        where f.id=family_timeline_photos.fact_id and f.person_id=family_timeline_photos.person_id
          and f.family_id=family_timeline_photos.family_id and f.collaborative
          and f.created_by=(select auth.uid())
      )
    )
    and (fact_id is null or exists (
      select 1 from public.family_person_profile_facts f
      where f.id=family_timeline_photos.fact_id and f.person_id=family_timeline_photos.person_id
        and f.family_id=family_timeline_photos.family_id
        and (not f.collaborative or f.created_by=(select auth.uid()))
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

commit;
