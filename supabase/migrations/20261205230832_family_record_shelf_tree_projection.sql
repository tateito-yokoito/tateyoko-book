begin;
create function family_private.record_shelf_person(input_family uuid, input_person uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  -- Match the person IDs in the tree's basic projection. No profile fields are read.
  select family_private.record_shelf_member(input_family)
    and exists (select 1 from public.persons p where p.id = input_person and p.family_id = input_family)
    and not exists (select 1 from family_private.person_dispositions d where d.person_id = input_person);
$$;
revoke all on function family_private.record_shelf_person(uuid,uuid) from public, anon, authenticated;
grant execute on function family_private.record_shelf_person(uuid,uuid) to authenticated;

alter policy family_record_people_read on public.family_record_people
  using (exists (
    select 1 from public.family_record_assets a
    where a.id = record_id and family_private.record_shelf_person(a.family_id,person_id)
  ));
alter policy family_record_people_add on public.family_record_people
  with check (exists (
    select 1 from public.family_record_assets a
    where a.id = record_id and family_private.record_shelf_person(a.family_id,person_id)
  ));
commit;
