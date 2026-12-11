begin;
create table family_private.sharing_group_display_people (
  group_id uuid not null references family_private.sharing_groups(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete cascade,
  primary key(group_id,person_id)
);
alter table family_private.sharing_group_display_people enable row level security;
revoke all on family_private.sharing_group_display_people from public,anon,authenticated;

create function public.list_family_home_groups(input_family uuid)
returns table(id uuid,name text,is_initial boolean,is_admin boolean,person_ids uuid[])
language sql stable security definer set search_path='' as $$
  select g.id,g.name,g.is_initial,m.is_admin,array(
    select p.person_id from family_private.sharing_group_display_people p
    where p.group_id=g.id and public.family_tree_person_visible(p.person_id)
    order by p.person_id
  )
  from family_private.sharing_groups g
  join family_private.sharing_group_members m on m.group_id=g.id and m.user_id=auth.uid()
  where g.family_id=input_family and family_private.tree_member(input_family,auth.uid())
    and public.family_place_access_allowed()
  order by g.is_initial desc,g.created_at,g.id;
$$;

create function public.set_family_home_group_person(input_group uuid,input_person uuid,input_show boolean)
returns void language plpgsql security definer set search_path='' as $$
declare tree uuid;
begin
  select g.family_id into tree
  from family_private.sharing_groups g
  join family_private.sharing_group_members m on m.group_id=g.id and m.user_id=auth.uid() and m.is_admin
  where g.id=input_group for share of m;
  if input_show is null or tree is null or not public.family_place_access_allowed()
    or not public.family_tree_person_visible(input_person)
    or not exists(select from public.persons p where p.id=input_person and p.family_id=tree) then
    raise insufficient_privilege;
  end if;
  if input_show then
    insert into family_private.sharing_group_display_people values(input_group,input_person) on conflict do nothing;
  else
    delete from family_private.sharing_group_display_people where group_id=input_group and person_id=input_person;
  end if;
end;
$$;
revoke all on function public.list_family_home_groups(uuid),public.set_family_home_group_person(uuid,uuid,boolean) from public,anon;
grant execute on function public.list_family_home_groups(uuid),public.set_family_home_group_person(uuid,uuid,boolean) to authenticated;
commit;
