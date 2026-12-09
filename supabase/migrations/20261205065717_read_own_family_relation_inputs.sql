begin;

-- A confirmation may only be offered for an active relation entered by
-- the current account. Do not expose other contributors' account IDs.
create function public.read_own_family_relation_inputs(input_family uuid)
returns uuid[]
language sql stable security definer set search_path='' as $$
  select coalesce(array_agg(r.id), '{}'::uuid[])
  from public.family_person_relations r
  join family_private.relation_contributors contributor on contributor.relation_id = r.id
  join public.families family on family.id = r.family_id
  where r.family_id = input_family and r.archived_at is null
    and contributor.registered_by = (select auth.uid())
    and family.owner_user_id = (select auth.uid())
    and (select public.family_place_access_allowed());
$$;

revoke all on function public.read_own_family_relation_inputs(uuid) from public, anon;
grant execute on function public.read_own_family_relation_inputs(uuid) to authenticated;

commit;
