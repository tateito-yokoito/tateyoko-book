begin;

-- Storage and legacy sharing lookups call this function outside row selection.
-- Apply the same person-page boundary there for collaborative events.
create or replace function public.family_shared_record_visible(input_kind text,input_record uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from family_private.record_audiences a where family_private.audience_allows(a) and case input_kind
    when 'fact' then a.fact_id=input_record and exists(select 1 from public.family_person_profile_facts f
      where f.id=input_record and f.family_id=a.family_id and public.family_tree_person_visible(f.person_id)
        and (not f.collaborative or family_private.family_person_timeline_area_allows(f.family_id,f.person_id)))
    when 'photo' then a.photo_id=input_record and public.family_place_access_allowed() and exists(
      select 1 from public.family_timeline_photos p join family_private.record_audiences parent
        on parent.family_id=p.family_id and
        ((p.fact_id is not null and parent.fact_id=p.fact_id and exists(select 1 from public.family_person_profile_facts f
            where f.id=p.fact_id and f.person_id=p.person_id and f.family_id=p.family_id
              and (not f.collaborative or family_private.family_person_timeline_area_allows(f.family_id,f.person_id))))
         or (p.profile_event is not null and parent.profile_id=p.person_id))
      where p.id=a.photo_id and p.ready and p.family_id=a.family_id and public.family_tree_person_visible(p.person_id)
        and family_private.audience_allows(parent))
    else false end);
$$;

commit;
