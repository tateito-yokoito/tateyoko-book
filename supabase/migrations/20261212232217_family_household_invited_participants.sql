begin;

create function family_private.household_invited_participant_count(input_family uuid)
returns bigint
language sql stable security definer set search_path='' as $$
  select count(*)
  from public.families f
  join public.family_memberships m on m.family_id=f.id and m.user_id<>f.owner_user_id
  join auth.users u on u.id=m.user_id and not u.is_anonymous
  where f.id=input_family
    and public.family_place_access_allowed()
    and family_private.tree_member(f.id,(select auth.uid()))
    and m.status='active' and m.accepted_at is not null and m.revoked_at is null
    and family_private.joined_household(f.id,m.user_id);
$$;

revoke all on function family_private.household_invited_participant_count(uuid) from public,anon,authenticated;
grant execute on function family_private.household_invited_participant_count(uuid) to authenticated;

-- Bind the private helper at definition time without granting schema access.
drop function public.list_family_household_picker_registered_people();
create function public.list_family_household_picker_registered_people()
returns table(id uuid,name text,can_manage boolean,self_name text,
  registered_person_count bigint,is_hidden boolean,invited_participant_count bigint)
language sql stable security invoker set search_path=''
begin atomic
  select house.id,house.name,house.can_manage,house.self_name,
    (select count(*) from public.read_family_tree_people(house.id)),
    house.is_hidden,family_private.household_invited_participant_count(house.id)
  from public.list_family_household_picker() house;
end;

revoke all on function public.list_family_household_picker_registered_people() from public,anon,authenticated;
grant execute on function public.list_family_household_picker_registered_people() to authenticated;

commit;
