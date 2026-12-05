begin;

create or replace function public.read_family_tree_people(input_family uuid)
returns setof jsonb language sql stable security definer set search_path='' as $$
  select person || jsonb_build_object('family_joined', exists (
    select 1 from public.family_memberships m
    where m.family_id = input_family
      and m.person_id = (person->>'id')::uuid
      and m.status = 'active'
      and m.accepted_at is not null
      and m.revoked_at is null
  ))
  from family_private.read_family_tree_people(input_family) person
  where not exists (
    select 1 from family_private.person_dispositions d
    where d.person_id = (person->>'id')::uuid
  );
$$;

commit;
