begin;

-- A family is the existing tree identity. Groups refer to this identity and
-- never acquire ownership of its people, stories or BOOK projects.
create table family_private.sharing_groups (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 80),
  is_initial boolean not null default false,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create unique index sharing_groups_initial on family_private.sharing_groups(family_id) where is_initial;
create index sharing_groups_family on family_private.sharing_groups(family_id);
create table family_private.sharing_group_members (
  group_id uuid not null references family_private.sharing_groups(id),
  user_id uuid not null references auth.users(id),
  is_admin boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (group_id,user_id)
);
create index sharing_members_user on family_private.sharing_group_members(user_id);
alter table family_private.sharing_groups enable row level security;
alter table family_private.sharing_group_members enable row level security;
revoke all on family_private.sharing_groups, family_private.sharing_group_members from public, anon, authenticated;

create function family_private.tree_member(tree uuid, actor uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select actor is not null and (exists(select 1 from public.families f where f.id=tree and f.owner_user_id=actor)
    or family_private.joined_household(tree,actor));
$$;

create function family_private.create_sharing_group(tree uuid, title text, initial_group boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if not family_private.tree_member(tree,auth.uid()) then
    raise exception '家系図への参加が必要です' using errcode='42501';
  end if;
  insert into family_private.sharing_groups(family_id,name,is_initial,created_by)
    values(tree,btrim(title),initial_group,auth.uid()) returning id into result;
  insert into family_private.sharing_group_members(group_id,user_id,is_admin) values(result,auth.uid(),true);
  return result;
end;
$$;

create function public.create_family_sharing_group(input_family uuid,input_name text)
returns uuid language sql security definer set search_path='' as $$
  select family_private.create_sharing_group(input_family,input_name,false);
$$;

create function public.ensure_family_group_home(input_family_name text default null)
returns uuid language plpgsql security invoker set search_path='' as $$
declare result uuid;
begin
  result := public.ensure_family_place_home(input_family_name);
  perform public.ensure_initial_family_group(result);
  return result;
end;
$$;

create function public.ensure_initial_family_group(input_family uuid)
returns void language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  select id into result from public.families where id=input_family and owner_user_id=auth.uid() for update;
  if result is null then raise exception '家系図の登録者のみ操作できます' using errcode='42501'; end if;
  if not exists(select 1 from family_private.sharing_groups where family_id=result and is_initial) then
    perform family_private.create_sharing_group(result,'我が家',true);
  end if;
end;
$$;

create function public.list_family_sharing_groups(input_family uuid)
returns table(id uuid,name text,is_admin boolean,members jsonb)
language sql stable security definer set search_path='' as $$
  select g.id,g.name,me.is_admin,(
    select jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(p.display_name,'参加者'),
      'is_admin',m.is_admin) order by m.joined_at,m.user_id)
    from family_private.sharing_group_members m
    left join public.family_memberships fm on fm.family_id=g.family_id and fm.user_id=m.user_id and fm.status='active'
    left join public.persons p on p.id=fm.person_id and p.family_id=g.family_id
    where m.group_id=g.id and family_private.tree_member(g.family_id,m.user_id))
  from family_private.sharing_groups g join family_private.sharing_group_members me on me.group_id=g.id
  where g.family_id=input_family and me.user_id=auth.uid() and family_private.tree_member(input_family,auth.uid())
  order by g.is_initial desc,g.created_at,g.id;
$$;

create function public.manage_family_sharing_group(input_group uuid,input_action text,input_user uuid default null,input_name text default null)
returns void language plpgsql security definer set search_path='' as $$
declare tree uuid; admin boolean;
begin
  select family_id into tree from family_private.sharing_groups where id=input_group for update;
  select is_admin into admin from family_private.sharing_group_members where group_id=input_group and user_id=auth.uid();
  if admin is null or not family_private.tree_member(tree,auth.uid())
    or (not admin and not (input_action='remove' and input_user is not distinct from auth.uid())) then
    raise exception '操作する権限がありません' using errcode='42501';
  end if;
  if input_action='rename' and admin then
    update family_private.sharing_groups set name=btrim(input_name) where id=input_group;
    return;
  end if;
  if input_user is null or not exists(select 1 from family_private.sharing_group_members where group_id=input_group and user_id=input_user)
    then raise exception '参加者を選んでください'; end if;
  case input_action
    when 'remove' then delete from family_private.sharing_group_members where group_id=input_group and user_id=input_user;
    when 'promote' then update family_private.sharing_group_members set is_admin=true where group_id=input_group and user_id=input_user;
    when 'demote' then update family_private.sharing_group_members set is_admin=false where group_id=input_group and user_id=input_user;
    else raise exception '操作を選んでください';
  end case;
  if not exists(select 1 from family_private.sharing_group_members m where m.group_id=input_group and m.is_admin
    and family_private.tree_member(tree,m.user_id)) then raise exception '最後の管理者です。先に別の管理者を指定してください'; end if;
end;
$$;

revoke all on function family_private.tree_member(uuid,uuid),family_private.create_sharing_group(uuid,text,boolean) from public,anon,authenticated;
revoke all on function public.ensure_family_group_home(text),public.ensure_initial_family_group(uuid),public.create_family_sharing_group(uuid,text),public.list_family_sharing_groups(uuid),
 public.manage_family_sharing_group(uuid,text,uuid,text) from public,anon;
grant execute on function public.ensure_family_group_home(text),public.ensure_initial_family_group(uuid),public.create_family_sharing_group(uuid,text),public.list_family_sharing_groups(uuid),
 public.manage_family_sharing_group(uuid,text,uuid,text) to authenticated;
commit;
