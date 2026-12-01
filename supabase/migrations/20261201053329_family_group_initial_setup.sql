begin;
create function family_private.immediate_family_display_people(tree uuid, subject uuid)
returns setof uuid language sql stable security definer set search_path='' as $$
  select subject
  union
  select case when r.person_a_id=subject then r.person_b_id else r.person_a_id end
  from public.family_person_relations r
  where r.family_id=tree and r.archived_at is null and (
    (r.relation_type='parent_child' and r.person_a_id=subject) or
    (r.relation_type='spouse' and r.spouse_end_reason is null and subject in (r.person_a_id,r.person_b_id))
  );
$$;

create or replace function public.ensure_initial_family_group(input_family uuid)
returns void language plpgsql security definer set search_path='' as $$
declare subject uuid; label text; grp uuid;
begin
  perform 1 from public.families where id=input_family and owner_user_id=auth.uid() for update;
  if not found then raise insufficient_privilege; end if;
  if exists(select from family_private.sharing_groups where family_id=input_family and is_initial) then return; end if;
  select p.id,p.display_name into subject,label
  from public.persons p join public.user_person_links l on l.person_id=p.id
  where p.family_id=input_family and l.user_id=auth.uid() and l.role='self'
  order by l.created_at,l.id limit 1;
  if subject is null then return; end if;
  grp:=family_private.create_sharing_group(input_family,left(coalesce(nullif(label,'名前未登録'),'自分'),77)||'の家族',true);
  insert into family_private.sharing_group_display_people
    select grp,person from family_private.immediate_family_display_people(input_family,subject) person;
end;
$$;

create function family_private.add_initial_group_relative() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.archived_at is not null or
    (new.relation_type<>'parent_child' and (new.relation_type<>'spouse' or new.spouse_end_reason is not null))
    then return new; end if;
  insert into family_private.sharing_group_display_people
    select g.id,case when l.person_id=new.person_a_id then new.person_b_id else new.person_a_id end
    from family_private.sharing_groups g join public.families f on f.id=g.family_id
    join public.user_person_links l on l.user_id=f.owner_user_id and l.role='self'
    join public.persons p on p.id=l.person_id and p.family_id=g.family_id
    where g.family_id=new.family_id and g.is_initial
      and (l.person_id=new.person_a_id or (new.relation_type='spouse' and l.person_id=new.person_b_id))
  on conflict do nothing;
  return new;
end;
$$;
create trigger add_initial_group_relative after insert on public.family_person_relations
for each row execute function family_private.add_initial_group_relative();

create function public.create_first_joined_family_group(input_family uuid,input_name text,input_display_people uuid[])
returns uuid language plpgsql security definer set search_path='' as $$
declare subject uuid; grp uuid;
begin
  select m.person_id into subject from public.family_memberships m
  where m.family_id=input_family and m.user_id=auth.uid() and m.status='active' for update;
  if subject is null or not public.family_ring_is_self(subject) or not public.family_place_access_allowed()
    or not public.family_tree_person_visible(subject) then raise insufficient_privilege; end if;
  if exists(select from family_private.sharing_group_members m join family_private.sharing_groups g on g.id=m.group_id
    where g.family_id=input_family and m.user_id=auth.uid()) then raise exception 'すでに家族グループに参加しています。'; end if;
  if exists(select from unnest(input_display_people) p
    where not public.family_tree_person_visible(p) or not exists(
      select from family_private.immediate_family_display_people(input_family,subject) allowed where allowed=p))
    then raise insufficient_privilege; end if;
  grp:=family_private.create_sharing_group(input_family,input_name,false);
  insert into family_private.sharing_group_display_people
    select grp,id from (select subject as id union select unnest(input_display_people)) people;
  return grp;
end;
$$;

create function public.family_group_invitation_options(input_family uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('family_id',input_family,'family_manager',false,'books','[]'::jsonb,
    'people',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,
      'linked',true,'family_joined',true,'is_self',l.user_id=auth.uid()) order by p.created_at,p.id)
      from public.persons p join public.user_person_links l on l.person_id=p.id and l.role='self'
      where p.family_id=input_family and public.family_tree_person_visible(p.id)
        and family_private.tree_member(input_family,l.user_id)), '[]'::jsonb))
  where public.family_place_access_allowed() and exists(
    select from public.list_family_home_groups(input_family) where is_admin);
$$;
revoke all on function public.family_group_invitation_options(uuid) from public,anon;
grant execute on function public.family_group_invitation_options(uuid) to authenticated;

revoke all on function family_private.immediate_family_display_people(uuid,uuid),family_private.add_initial_group_relative() from public,anon,authenticated;
revoke all on function public.create_first_joined_family_group(uuid,text,uuid[]) from public,anon;
grant execute on function public.create_first_joined_family_group(uuid,text,uuid[]) to authenticated;
commit;
