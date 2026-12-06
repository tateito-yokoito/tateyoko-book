begin;

create function public.list_family_household_picker_registered_people()
returns table(id uuid,name text,can_manage boolean,self_name text,registered_person_count bigint,is_hidden boolean)
language sql stable security invoker set search_path='' as $$
  select house.id,house.name,house.can_manage,house.self_name,
    (select count(*) from public.read_family_tree_people(house.id)),
    house.is_hidden
  from public.list_family_household_picker() house;
$$;

revoke all on function public.list_family_household_picker_registered_people() from public,anon,authenticated;
grant execute on function public.list_family_household_picker_registered_people() to authenticated;

commit;
