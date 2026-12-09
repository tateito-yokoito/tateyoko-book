begin;

alter table public.family_person_profile_facts add column removed_at timestamptz;
create policy family_timeline_removed_fact_guard on public.family_person_profile_facts
  as restrictive for select to authenticated using (removed_at is null);
create policy family_timeline_removed_fact_update_guard on public.family_person_profile_facts
  as restrictive for update to authenticated using (removed_at is null) with check (removed_at is null);

create function public.remove_family_collaborative_fact(input_fact uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.family_person_profile_facts f set removed_at=coalesce(f.removed_at,now())
  where f.id=input_fact and f.collaborative and f.created_by=auth.uid()
    and family_private.record_shelf_person(f.family_id,f.person_id);
  if not found then raise insufficient_privilege; end if;
end;
$$;
revoke all on function public.remove_family_collaborative_fact(uuid) from public,anon,authenticated;
grant execute on function public.remove_family_collaborative_fact(uuid) to authenticated;

create or replace function family_private.family_collaborative_timeline_attachment_allows(input_fact uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select not exists(
    select from public.family_person_profile_facts f where f.id=input_fact and f.collaborative
      and (f.removed_at is not null or not (
        (f.created_by=auth.uid() and family_private.record_shelf_member(f.family_id))
         or (family_private.family_person_timeline_area_allows(f.family_id,f.person_id)
           and public.family_shared_record_visible('fact',f.id))
      ))
  );
$$;

-- Storage and legacy sharing lookups call this function outside row selection.
-- Apply the same person-page boundary there for collaborative events.
create or replace function public.family_shared_record_visible(input_kind text,input_record uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from family_private.record_audiences a where family_private.audience_allows(a) and case input_kind
    when 'fact' then a.fact_id=input_record and exists(select 1 from public.family_person_profile_facts f
      where f.removed_at is null and f.id=input_record and f.family_id=a.family_id and public.family_tree_person_visible(f.person_id)
        and (not f.collaborative or family_private.family_person_timeline_area_allows(f.family_id,f.person_id)))
    when 'photo' then a.photo_id=input_record and public.family_place_access_allowed() and exists(
      select 1 from public.family_timeline_photos p join family_private.record_audiences parent
        on parent.family_id=p.family_id and
        ((p.fact_id is not null and parent.fact_id=p.fact_id and exists(select 1 from public.family_person_profile_facts f
            where f.removed_at is null and f.id=p.fact_id and f.person_id=p.person_id and f.family_id=p.family_id
              and (not f.collaborative or family_private.family_person_timeline_area_allows(f.family_id,f.person_id))))
         or (p.profile_event is not null and parent.profile_id=p.person_id))
      where p.id=a.photo_id and p.ready and p.family_id=a.family_id and public.family_tree_person_visible(p.person_id)
        and family_private.audience_allows(parent))
    else false end);
$$;

commit;
