begin;

create function family_private.read_tree_participants(input_family uuid)
returns table (
  entry_id uuid,
  person_id uuid,
  joined_at timestamptz,
  inviter_name text,
  is_creator boolean,
  is_self boolean,
  group_names text[]
)
language sql stable security definer set search_path='' as $$
  with members as materialized (
    select * from family_private.home_tree_members(input_family)
  ),
  visible_people as materialized (
    select (p->>'id')::uuid as id, p->>'display_name' as name
    from public.read_family_tree_people(input_family) p
    where (p->>'profile_hidden')::boolean is not true
  ),
  identified as materialized (
    select m.*, p.id as visible_person, p.name as visible_name
    from members m
    left join lateral (
      select l.person_id from public.user_person_links l
      join public.persons person on person.id=l.person_id and person.family_id=input_family
      where l.user_id=m.account_id and l.role='self' and m.person_id is null
      order by l.created_at,l.id limit 1
    ) self_link on true
    left join visible_people p on p.id=coalesce(m.person_id,self_link.person_id)
    where exists (select from members viewer where viewer.account_id=auth.uid())
  )
  select m.entry_id,m.visible_person,
    case when m.visible_person is not null or m.account_id=auth.uid() then m.joined_at end,
    case when m.visible_person is not null or m.account_id=auth.uid() then inviter.visible_name end,
    m.owner,m.account_id=auth.uid(),array(
      select g.name from family_private.sharing_groups g
      join family_private.sharing_group_members assigned on assigned.group_id=g.id
        and assigned.user_id=m.account_id
      join family_private.sharing_group_members viewer on viewer.group_id=g.id and viewer.user_id=auth.uid()
      where g.family_id=input_family and (m.visible_person is not null or m.account_id=auth.uid())
      order by g.is_initial desc,g.created_at,g.id
    )
  from identified m
  left join public.family_memberships fm on not m.owner and fm.id=m.entry_id
  left join identified inviter on inviter.account_id=fm.invited_by_user_id
  order by (m.account_id=auth.uid()) desc,m.owner desc,m.joined_at,m.entry_id;
$$;

revoke all on function family_private.read_tree_participants(uuid) from public, anon, authenticated;
grant execute on function family_private.read_tree_participants(uuid) to authenticated;

create function public.read_family_tree_participants(input_family uuid)
returns table (
  entry_id uuid,
  person_id uuid,
  joined_at timestamptz,
  inviter_name text,
  is_creator boolean,
  is_self boolean,
  group_names text[]
)
language sql stable security invoker set search_path='' as $$
  select * from family_private.read_tree_participants(input_family);
$$;

revoke all on function public.read_family_tree_participants(uuid) from public, anon, authenticated;
grant execute on function public.read_family_tree_participants(uuid) to authenticated;

commit;
