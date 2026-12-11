begin;
create table family_private.record_audiences (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  profile_id uuid unique references public.persons(id),
  story_id uuid unique references public.family_free_stories(id) on delete cascade,
  fact_id uuid unique references public.family_person_profile_facts(id) on delete cascade,
  photo_id uuid unique references public.family_timeline_photos(id) on delete cascade,
  scope text not null check(scope in ('private','group','tree')),
  changed_by uuid not null references auth.users(id),
  changed_at timestamptz not null default now(),
  check(num_nonnulls(profile_id,story_id,fact_id,photo_id)=1)
);
create table family_private.record_audience_groups (
  audience_id uuid not null references family_private.record_audiences(id) on delete cascade,
  group_id uuid not null references family_private.sharing_groups(id),
  primary key(audience_id,group_id)
);
alter table family_private.record_audiences enable row level security;
alter table family_private.record_audience_groups enable row level security;
revoke all on family_private.record_audiences,family_private.record_audience_groups from public,anon,authenticated;

create function family_private.audience_allows(a family_private.record_audiences)
returns boolean language sql stable security definer set search_path='' as $$
  select family_private.tree_member(a.family_id,auth.uid()) and (a.scope='tree' or
    (a.scope='group' and exists(select 1 from family_private.record_audience_groups ag
      join family_private.sharing_groups g on g.id=ag.group_id and g.family_id=a.family_id
      join family_private.sharing_group_members m on m.group_id=g.id and m.user_id=auth.uid()
      where ag.audience_id=a.id)));
$$;

create or replace function public.family_free_story_can_read(input_story_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select public.family_place_access_allowed() and exists(select 1 from public.family_free_stories s
    join public.persons p on p.id=s.person_id and p.family_id=s.family_id
    join public.families f on f.id=s.family_id
    left join family_private.record_audiences a on a.story_id=s.id and a.family_id=s.family_id
    where s.id=input_story_id and (public.family_ring_is_self(s.person_id)
      or (s.visibility='family' and (
        (s.created_by=auth.uid() and f.owner_user_id=auth.uid())
        or public.person_story_co_manager_allowed(s.person_id)
        or family_private.audience_allows(a)))));
$$;

create function public.set_family_record_audience(input_kind text,input_record uuid,input_scope text,input_group uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare tree uuid; subject uuid; owner_id uuid; audience uuid; locked boolean:=false;
begin
  if input_scope is null or input_scope not in ('tree','group','private')
    or ((input_scope='group')<>(input_group is not null)) then raise exception '共有先を確認してください'; end if;
  case input_kind
    when 'profile' then
      select p.family_id,p.id,f.owner_user_id into tree,subject,owner_id from public.persons p join public.families f on f.id=p.family_id where p.id=input_record for update of p;
      if exists(select 1 from public.user_person_links l where l.person_id=subject and l.role='self') then owner_id:=null; end if;
    when 'story' then
      select s.family_id,s.person_id,s.created_by,s.visibility='private' into tree,subject,owner_id,locked from public.family_free_stories s where id=input_record for update;
    when 'fact' then
      select f.family_id,f.person_id,f.created_by into tree,subject,owner_id from public.family_person_profile_facts f where id=input_record for update;
    when 'photo' then raise exception '写真の共有設定は準備中です';
    else raise exception '共有対象を選んでください';
  end case;
  if tree is null or not family_private.tree_member(tree,auth.uid())
    or not (owner_id is not distinct from auth.uid() or public.family_ring_is_self(subject))
    or (locked and input_scope<>'private') then raise exception 'この共有先には変更できません' using errcode='42501'; end if;
  if input_group is not null and not exists(select 1 from family_private.sharing_groups g join family_private.sharing_group_members m
    on m.group_id=g.id where g.family_id=tree and g.id=input_group and m.user_id=auth.uid()) then
    raise exception '共有先を確認してください' using errcode='42501'; end if;
  select a.id into audience from family_private.record_audiences a where a.family_id=tree and case input_kind
    when 'profile' then a.profile_id=input_record when 'story' then a.story_id=input_record when 'fact' then a.fact_id=input_record else a.photo_id=input_record end;
  if audience is null then
    insert into family_private.record_audiences(family_id,profile_id,story_id,fact_id,photo_id,scope,changed_by)
      values(tree,case when input_kind='profile' then input_record end,case when input_kind='story' then input_record end,
        case when input_kind='fact' then input_record end,case when input_kind='photo' then input_record end,input_scope,auth.uid()) returning id into audience;
  else
    update family_private.record_audiences set scope=input_scope,changed_by=auth.uid(),changed_at=now() where id=audience;
    delete from family_private.record_audience_groups where audience_id=audience;
  end if;
  if input_group is not null then insert into family_private.record_audience_groups values(audience,input_group); end if;
end;
$$;

create function family_private.clear_locked_story_audience() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.visibility='private' and old.visibility is distinct from new.visibility then
    delete from family_private.record_audiences where story_id=new.id;
  end if;
  return new;
end;
$$;
create trigger clear_locked_story_audience after update of visibility on public.family_free_stories for each row execute function family_private.clear_locked_story_audience();
revoke all on function family_private.clear_locked_story_audience(),family_private.audience_allows(family_private.record_audiences) from public,anon,authenticated;

create function public.read_family_tree_people(input_family uuid)
returns setof jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',p.id,'family_id',p.family_id,'display_name',p.display_name,'given_name',p.given_name,'family_name',p.family_name,
    'birth_year',p.birth_year,'death_year',p.death_year,'is_deceased',p.is_deceased,'portrait_storage_path',p.portrait_storage_path,'gender',p.gender,'created_at',p.created_at)
    || case when public.family_ring_is_self(p.id) or (f.owner_user_id=auth.uid() and not exists(select 1 from public.user_person_links l where l.person_id=p.id and l.role='self'))
      or family_private.audience_allows(a) then jsonb_build_object('birth_month',p.birth_month,'birth_day',p.birth_day,'birth_time',p.birth_time,
      'death_month',p.death_month,'death_day',p.death_day,'notes',p.notes,'family_name_kana',p.family_name_kana,'given_name_kana',p.given_name_kana,
      'maiden_name',p.maiden_name,'maiden_name_kana',p.maiden_name_kana)
    else '{}'::jsonb end
    || case when f.owner_user_id=auth.uid() then jsonb_build_object('portrait_source_storage_path',p.portrait_source_storage_path) else '{}'::jsonb end
  from public.persons p join public.families f on f.id=p.family_id left join family_private.record_audiences a on a.profile_id=p.id
  where p.family_id=input_family and family_private.tree_member(input_family,auth.uid()) and
    (not public.family_person_managed(p.id) or public.family_person_creator(p.id))
  order by p.created_at,p.id;
$$;
create function public.family_tree_person_visible(input_person uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.persons p where p.id=input_person and family_private.tree_member(p.family_id,auth.uid())
    and (not public.family_person_managed(p.id) or public.family_person_creator(p.id)));
$$;
revoke all on function public.family_tree_person_visible(uuid) from public,anon;
grant execute on function public.family_tree_person_visible(uuid) to authenticated;
alter policy own_note_create on public.family_person_private_notes with check(user_id=(select auth.uid()) and public.family_tree_person_visible(person_id));

create function public.family_shared_record_visible(input_kind text,input_record uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from family_private.record_audiences a where
   (case input_kind when 'fact' then a.fact_id=input_record when 'photo' then a.photo_id=input_record else false end)
   and family_private.audience_allows(a));
$$;
revoke all on function public.family_shared_record_visible(text,uuid) from public,anon;
grant execute on function public.family_shared_record_visible(text,uuid) to authenticated;
create policy shared_family_fact_read on public.family_person_profile_facts for select to authenticated
 using(public.family_shared_record_visible('fact',id));
-- Retain all existing storage and managed-person policies. Additional
-- viewers receive only the explicit projection from read_family_tree_people.
create policy tree_basic_projection_only on public.persons as restrictive for select to authenticated using
 (not public.can_read_joined_household(family_id) or public.family_ring_is_self(id)
  or public.family_person_creator(id) or exists(select 1 from public.families f where f.id=family_id and f.owner_user_id=auth.uid()));
revoke all on function public.set_family_record_audience(text,uuid,text,uuid),public.read_family_tree_people(uuid) from public,anon;
grant execute on function public.set_family_record_audience(text,uuid,text,uuid),public.read_family_tree_people(uuid) to authenticated;
commit;
