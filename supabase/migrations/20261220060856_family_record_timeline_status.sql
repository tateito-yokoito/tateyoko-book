begin;

create index timeline_retained_media_source_idx on family_private.timeline_retained_media(source_asset);

create function public.family_record_timeline_status(input_person uuid, input_asset uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare
  record public.family_record_assets%rowtype;
  linked_fact uuid;
  publication record;
begin
  if auth.uid() is null or input_asset is null or not public.family_place_access_allowed() then
    return null;
  end if;
  select * into record from family_private.read_family_record_context(input_person,input_asset)
  where removed_at is null;
  if not found then return null; end if;

  if (record.timeline_person_id=input_person and record.event_year is not null and nullif(btrim(record.title),'') is not null)
    or exists (
      select from family_private.profile_event_records attachment
      where attachment.person_id=input_person and attachment.record_id=input_asset
        and (record.owner_user_id=auth.uid() or family_private.family_person_timeline_area_allows(record.family_id,input_person))
    ) then return 'published'; end if;

  select fact.id into linked_fact
    from family_private.record_events link
    join public.family_person_profile_facts fact on fact.id=link.fact_id
    where link.record_id=input_asset and fact.removed_at is null and fact.show_in_timeline;
  if linked_fact is not null and family_private.event_visible_on_person(input_person,linked_fact) then
    return 'published';
  end if;

  for publication in
    select posted.fact_id,request.requested_by from family_private.timeline_retained_media media
    join family_private.timeline_publications posted on posted.fact_id=media.fact_id
    join public.family_person_profile_facts fact on fact.id=posted.fact_id
    join public.family_record_assets copy on copy.id=media.asset_id
    join family_private.timeline_publication_requests request on request.id=posted.fact_id
    where posted.person_id=input_person and fact.removed_at is null and fact.show_in_timeline
      and copy.ready and copy.removed_at is null and media.source_asset=input_asset
  loop
    if publication.requested_by=auth.uid() or family_private.event_visible_on_person(input_person,publication.fact_id) then
      return 'published';
    end if;
  end loop;

  if exists (
    select from family_private.timeline_publication_sources source
    join family_private.timeline_publication_requests request on request.id=source.request_id
    where source.asset_id=input_asset and request.person_id=input_person
      and request.requested_by=auth.uid() and request.status='pending'
  ) then return 'pending'; end if;

  return 'available';
end;
$$;

revoke all on function public.family_record_timeline_status(uuid,uuid) from public,anon,authenticated;
grant execute on function public.family_record_timeline_status(uuid,uuid) to authenticated;

commit;
