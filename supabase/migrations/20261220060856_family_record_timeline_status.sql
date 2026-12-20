begin;

create function public.family_record_timeline_status(input_person uuid, input_asset uuid)
returns text language sql stable security definer set search_path='' as $$
  select case
    when (a.timeline_person_id=input_person and a.event_year is not null and nullif(btrim(a.title),'') is not null)
    or exists (
      select from family_private.list_family_profile_event_records(input_person) event_record
      where event_record.id=a.id
    ) or exists (
      select from family_private.record_events link
      join public.family_person_profile_facts fact on fact.id=link.fact_id
      where link.record_id=a.id and fact.removed_at is null and fact.show_in_timeline
        and family_private.event_visible_on_person(input_person,fact.id)
    ) or exists (
      select from family_private.timeline_retained_media media
      join family_private.timeline_publications publication on publication.fact_id=media.fact_id
      join public.family_person_profile_facts fact on fact.id=publication.fact_id
      join public.family_record_assets copy on copy.id=media.asset_id
      where publication.person_id=input_person and fact.removed_at is null and fact.show_in_timeline
        and copy.ready and copy.removed_at is null
        and (media.asset_id=a.id or media.source_asset=a.id)
        and (family_private.event_visible_on_person(input_person,fact.id) or exists (
          select from family_private.timeline_publication_requests request
          where request.id=publication.fact_id and request.requested_by=auth.uid()
        ))
    ) then 'published'
    when exists (
      select from family_private.timeline_publication_sources source
      join family_private.timeline_publication_requests request on request.id=source.request_id
      where source.asset_id=a.id and request.person_id=input_person
        and request.requested_by=auth.uid() and request.status='pending'
    ) then 'pending'
    else 'available'
  end
  from family_private.read_family_record_context(input_person,input_asset) a
  where auth.uid() is not null and input_asset is not null and public.family_place_access_allowed();
$$;

revoke all on function public.family_record_timeline_status(uuid,uuid) from public,anon,authenticated;
grant execute on function public.family_record_timeline_status(uuid,uuid) to authenticated;

commit;
