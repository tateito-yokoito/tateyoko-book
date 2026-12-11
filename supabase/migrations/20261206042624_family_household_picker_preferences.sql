begin;

create table family_private.household_picker_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  hidden boolean not null default true,
  primary key (user_id,family_id)
);
alter table family_private.household_picker_preferences enable row level security;
revoke all on family_private.household_picker_preferences from public,anon,authenticated;

create function public.list_family_household_picker()
returns table(id uuid,name text,can_manage boolean,self_name text,participant_count bigint,is_hidden boolean)
language sql stable security definer set search_path='' as $$
  select house.id,house.name,house.can_manage,person.display_name,
    (select count(*) from (
      select tree.owner_user_id as user_id
      union
      select m.user_id from public.family_memberships m
      where m.family_id=house.id and m.status='active'
        and family_private.joined_household(house.id,m.user_id)
    ) member join auth.users u on u.id=member.user_id and not u.is_anonymous),
    coalesce(pref.hidden,false)
  from public.list_family_place_households() house
  join public.families tree on tree.id=house.id
  left join family_private.household_picker_preferences pref on pref.family_id=house.id and pref.user_id=auth.uid()
  left join lateral (
    select p.display_name from public.user_person_links l
    join public.persons p on p.id=l.person_id and p.family_id=house.id
    where l.user_id=auth.uid() and l.role='self'
      and not exists (select 1 from family_private.person_dispositions d where d.person_id=p.id)
    order by l.created_at,l.id limit 1
  ) person on true
  where auth.uid() is not null and coalesce(auth.jwt()->>'is_anonymous','false')='false'
  order by house.can_manage desc, tree.created_at,house.id;
$$;

create function public.set_family_household_picker_hidden(input_family uuid,input_hidden boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or input_hidden is null or coalesce(auth.jwt()->>'is_anonymous','false')<>'false'
     or not exists(select from public.list_family_place_households() h where h.id=input_family) then
    raise exception '操作できる家系図を選んでください' using errcode='42501';
  end if;
  if input_hidden then
    insert into family_private.household_picker_preferences(user_id,family_id)
      values(auth.uid(),input_family) on conflict (user_id,family_id) do nothing;
  else
    delete from family_private.household_picker_preferences where user_id=auth.uid() and family_id=input_family;
  end if;
end;
$$;
revoke all on function public.list_family_household_picker(),public.set_family_household_picker_hidden(uuid,boolean) from public,anon,authenticated;
grant execute on function public.list_family_household_picker(),public.set_family_household_picker_hidden(uuid,boolean) to authenticated;

commit;
