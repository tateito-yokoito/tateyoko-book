begin;

create table family_private.person_edit_permissions (
  person_id uuid not null references public.persons(id) on delete cascade,
  editor_id uuid not null references auth.users(id) on delete cascade,
  capability text not null check (capability in ('profile')),
  origin text not null check (origin in ('migration','invitation','person')),
  enabled boolean not null,
  changed_at timestamptz not null default now(),
  primary key (person_id,editor_id,capability)
);
create table family_private.person_edit_permission_events (
  id bigint generated always as identity primary key,
  person_id uuid not null references public.persons(id) on delete cascade,
  actor_id uuid,
  editor_id uuid,
  action text not null,
  fields text[] not null default '{}',
  created_at timestamptz not null default now()
);
alter table family_private.person_edit_permissions enable row level security;
alter table family_private.person_edit_permission_events enable row level security;
revoke all on family_private.person_edit_permissions, family_private.person_edit_permission_events from public,anon,authenticated;

create function family_private.profile_family_account(tree uuid, account uuid) returns boolean
language sql stable set search_path='' as $$
  select family_private.tree_member(tree,account) and exists (
    select from auth.users u where u.id=account and u.deleted_at is null and not coalesce(u.is_anonymous,false)
  );
$$;

create function family_private.close_profile_relationship(tree uuid, subject uuid, relative uuid) returns boolean
language sql stable set search_path='' as $$
  select subject<>relative and exists (
    select from public.family_person_relations r
    where r.family_id=tree and r.archived_at is null and
      ((r.person_a_id=subject and r.person_b_id=relative) or (r.person_b_id=subject and r.person_a_id=relative))
      and (r.relation_type='parent_child' or (r.relation_type='spouse' and r.spouse_end_reason is null))
  ) or (subject<>relative and exists (
    select from public.family_person_relations first
    join public.family_person_relations second on first.person_b_id=second.person_a_id
    where first.family_id=tree and second.family_id=tree and first.archived_at is null and second.archived_at is null
      and first.relation_type='parent_child' and second.relation_type='parent_child'
      and ((first.person_a_id=subject and second.person_b_id=relative)
        or (first.person_a_id=relative and second.person_b_id=subject))
  ));
$$;

create function family_private.profile_permission_active(target uuid, editor uuid) returns boolean
language sql volatile set search_path='' as $$
  select exists (
    select from family_private.person_edit_permissions permission
    join public.persons p on p.id=permission.person_id
    join public.user_person_links subject on subject.person_id=p.id and subject.role='self'
    where p.id=target and permission.editor_id=editor and permission.capability='profile' and permission.enabled
      and not coalesce(p.is_deceased,false)
      and not exists(select from family_private.person_dispositions d where d.person_id=p.id)
      and family_private.profile_family_account(p.family_id,editor)
      and family_private.profile_family_account(p.family_id,subject.user_id)
  );
$$;

create function family_private.record_person_permission_event() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' or old.enabled is distinct from new.enabled then
    insert into family_private.person_edit_permission_events(person_id,actor_id,editor_id,action,fields)
    values(new.person_id,auth.uid(),new.editor_id,case when new.enabled then 'allow' else 'deny' end,array[new.capability]);
  end if;
  return new;
end;
$$;
create trigger record_person_permission_event after insert or update on family_private.person_edit_permissions
for each row execute function family_private.record_person_permission_event();

create function family_private.expire_person_permissions_on_leave() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and new.status='active' and new.revoked_at is null then return new; end if;
  update family_private.person_edit_permissions permission set enabled=false,changed_at=now()
  from public.persons p
  where p.id=permission.person_id and p.family_id=old.family_id and permission.enabled
    and (permission.editor_id=old.user_id or exists(select from public.user_person_links l
      where l.person_id=p.id and l.user_id=old.user_id and l.role='self'));
  return old;
end;
$$;
create trigger expire_person_permissions_on_leave after update of status,revoked_at or delete on public.family_memberships
for each row when (old.status='active') execute function family_private.expire_person_permissions_on_leave();

create function public.family_profile_edit_permissions(input_person uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare tree uuid;
begin
  if not public.family_place_access_allowed() or not public.family_ring_is_self(input_person)
    or not public.family_tree_person_visible(input_person) then raise insufficient_privilege; end if;
  select p.family_id into strict tree from public.persons p where p.id=input_person and not coalesce(p.is_deceased,false);
  return jsonb_build_object('people',coalesce((
    select jsonb_agg(jsonb_build_object('id',candidate.user_id,'name',candidate.name,
      'enabled',coalesce(permission.enabled,false),'available',candidate.available) order by candidate.name,candidate.user_id)
    from (
      select distinct on (l.user_id) l.user_id,item->>'display_name' as name,true as available
      from public.read_family_tree_people(tree) item
      join public.user_person_links l on l.person_id=(item->>'id')::uuid and l.role='self'
      where l.user_id<>auth.uid() and family_private.profile_family_account(tree,l.user_id)
        and coalesce((item->>'profile_hidden')::boolean,false)=false
      union all
      select ep.editor_id,'現在は表示できない家族',false
      from family_private.person_edit_permissions ep
      where ep.person_id=input_person and ep.capability='profile' and ep.enabled
        and not exists(
          select from public.read_family_tree_people(tree) item
          join public.user_person_links l on l.person_id=(item->>'id')::uuid and l.role='self'
          where l.user_id=ep.editor_id and family_private.profile_family_account(tree,l.user_id)
            and coalesce((item->>'profile_hidden')::boolean,false)=false)
    ) candidate
    left join family_private.person_edit_permissions permission on permission.person_id=input_person
      and permission.editor_id=candidate.user_id and permission.capability='profile'
  ),'[]'));
end;
$$;

create function public.set_family_profile_edit_permission(input_person uuid,input_editor uuid,input_enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
declare p public.persons%rowtype;
begin
  if input_enabled is null or input_editor is null or input_editor=auth.uid() or not public.family_place_access_allowed()
    or not public.family_ring_is_self(input_person) or not public.family_tree_person_visible(input_person)
    then raise insufficient_privilege; end if;
  select * into strict p from public.persons where id=input_person and not coalesce(is_deceased,false) for update;
  if input_enabled and (not family_private.profile_family_account(p.family_id,input_editor)
    or not exists(select from public.user_person_links l join public.persons relative on relative.id=l.person_id
      where l.role='self' and l.user_id=input_editor and relative.family_id=p.family_id
        and not exists(select from family_private.person_dispositions d where d.person_id=relative.id)))
    then raise insufficient_privilege; end if;
  insert into family_private.person_edit_permissions(person_id,editor_id,capability,origin,enabled)
  values(p.id,input_editor,'profile','person',input_enabled)
  on conflict(person_id,editor_id,capability) do update set origin='person',enabled=excluded.enabled,changed_at=now()
  where person_edit_permissions.enabled is distinct from excluded.enabled;
end;
$$;

create function public.accept_family_invitation_with_profile_edit(input_token text,input_profile_edit boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare inv family_private.household_invites; accepted jsonb; choice jsonb;
begin
  select * into inv from family_private.household_invites
    where token_hash=extensions.digest(input_token,'sha256') for update;
  choice:=public.preview_family_invitation(input_token)->'profile_editor';
  accepted:=public.accept_family_invitation(input_token,true);
  if input_profile_edit is not null and choice is not null and choice<>'null'::jsonb and inv.accepted_at is null and inv.include_family and inv.start_join is null
    and inv.issuer_id<>auth.uid() and family_private.profile_family_account(inv.family_id,inv.issuer_id)
    and public.family_ring_is_self(inv.person_id)
    and exists(select from public.persons p where p.id=inv.person_id and not coalesce(p.is_deceased,false)) then
    insert into family_private.person_edit_permissions(person_id,editor_id,capability,origin,enabled)
      values(inv.person_id,inv.issuer_id,'profile','invitation',input_profile_edit)
      on conflict(person_id,editor_id,capability) do nothing;
  end if;
  return accepted;
end;
$$;

-- Only documented prior involvement qualifies for the initial grant. A generic
-- tree role or a matching surname alone is insufficient.
create function family_private.initial_profile_permission_candidates()
returns table(person_id uuid,editor_id uuid,evidence text) language sql stable set search_path='' as $$
  select distinct on (p.id,relative_link.user_id) p.id,relative_link.user_id,prior.evidence
  from public.persons p
  join public.user_person_links subject on subject.person_id=p.id and subject.role='self'
  join public.families f on f.id=p.family_id
  cross join lateral (
    select registration.registered_by, 'registrar'::text as evidence, 1 as priority
    from family_private.tree_contributors registration where registration.person_id=p.id
    union all
    select contribution.registered_by,'field_contributor',2
    from family_private.profile_field_contributors contribution where contribution.person_id=p.id
    union all
    select f.owner_user_id,'tree_owner_and_inviter',3
    from public.family_memberships m where m.family_id=p.family_id and m.user_id=subject.user_id and m.person_id=p.id
      and m.status='active' and m.revoked_at is null and m.accepted_at is not null and m.invited_by_user_id=f.owner_user_id
  ) prior
  join public.user_person_links relative_link on relative_link.user_id=prior.registered_by and relative_link.role='self'
    and relative_link.user_id<>subject.user_id
  join public.persons relative on relative.id=relative_link.person_id and relative.family_id=p.family_id and relative.id<>p.id
  where not coalesce(p.is_deceased,false)
    and not exists(select from family_private.person_dispositions d where d.person_id in (p.id,relative.id))
    and family_private.profile_family_account(p.family_id,subject.user_id)
    and family_private.profile_family_account(p.family_id,relative_link.user_id)
    and family_private.close_profile_relationship(p.family_id,p.id,relative.id)
    and not exists(select from family_private.person_edit_permissions ep where ep.person_id=p.id
      and ep.editor_id=relative_link.user_id and ep.capability='profile')
    and not exists(select from family_private.profile_change_requests r
      where r.person_id=p.id and r.requested_by=relative_link.user_id and r.status='denied')
    and (select h.action is distinct from 'protected' from family_private.profile_portrait_history h
      where h.person_id=p.id and h.action in ('protected','delegated') order by h.id desc limit 1) is not false
  order by p.id,relative_link.user_id,prior.priority,relative.id;
$$;

insert into family_private.person_edit_permissions(person_id,editor_id,capability,origin,enabled)
select person_id,editor_id,'profile','migration',true from family_private.initial_profile_permission_candidates()
on conflict(person_id,editor_id,capability) do nothing;

revoke all on function family_private.profile_family_account(uuid,uuid),
  family_private.close_profile_relationship(uuid,uuid,uuid),family_private.profile_permission_active(uuid,uuid),
  family_private.record_person_permission_event(),family_private.expire_person_permissions_on_leave(),
  family_private.initial_profile_permission_candidates(),
  public.family_profile_edit_permissions(uuid),public.set_family_profile_edit_permission(uuid,uuid,boolean),
  public.accept_family_invitation_with_profile_edit(text,boolean) from public,anon,authenticated;
grant execute on function public.family_profile_edit_permissions(uuid),
  public.set_family_profile_edit_permission(uuid,uuid,boolean),
  public.accept_family_invitation_with_profile_edit(text,boolean) to authenticated;
create or replace function public.preview_family_invitation(input_token text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog,public as $$
declare inv family_private.household_invites%rowtype; helper public.persons%rowtype;
begin
  if input_token !~ '^[a-f0-9]{64}$' then return null; end if;
  select * into inv from family_private.household_invites where token_hash=extensions.digest(input_token,'sha256');
  if inv.id is null or inv.cancelled_at is not null or inv.expires_at<=now()
    or not coalesce(family_private.household_recipient_matches(inv,auth.uid()),false) then return null; end if;
  if inv.include_family and inv.start_join is null and inv.accepted_at is null and inv.issuer_id<>auth.uid()
    and family_private.profile_family_account(inv.family_id,inv.issuer_id) then
    select p.* into helper from public.persons p join public.user_person_links l on l.person_id=p.id
    where p.family_id=inv.family_id and l.user_id=inv.issuer_id and l.role='self'
      and not exists(select from family_private.person_dispositions d where d.person_id=p.id)
      and p.display_name not like '%@%'
    order by l.created_at,l.id limit 1;
  end if;
  return jsonb_build_object('profile_editor',case when helper.id is not null then jsonb_build_object(
      'name',helper.display_name,
      'registered',exists(select from family_private.tree_contributors t where t.person_id=inv.person_id and t.registered_by=inv.issuer_id),
      'default_enabled',family_private.close_profile_relationship(inv.family_id,inv.person_id,helper.id)) end,
    'person_name',(select display_name from public.persons where id=inv.person_id),
    'include_family',inv.include_family,'start_join',inv.start_join,'accepted',inv.accepted_at is not null,
    'books',(select coalesce(jsonb_agg(jsonb_build_object('title',p.title,'role',x.role)
      order by case when x.role='subject' then 0 else 1 end,p.created_at,p.id),'[]'::jsonb)
      from jsonb_to_recordset(inv.books) x(project_id uuid,role text)
      join public.book_projects p on p.id=x.project_id));
end;
$$;

create or replace function public.family_profile_editor(input_person uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p public.persons%rowtype; v text; permitted boolean; delegated boolean; a family_private.record_audiences%rowtype;
  g uuid; unified boolean; d family_private.profile_edit_drafts%rowtype; visible jsonb;
begin
  if not public.family_place_access_allowed() or not public.family_tree_person_visible(input_person) then raise insufficient_privilege; end if;
  select * into strict p from public.persons where id=input_person;
  select * into a from family_private.record_audiences where profile_id=p.id;
  unified:=exists(select from family_private.basic_profile_sharing where person_id=p.id);
  select group_id into g from family_private.record_audience_groups where audience_id=a.id;
  select xmin::text||':'||coalesce(a.changed_at::text,'') into v from public.persons where id=p.id;
  permitted:=family_private.profile_manager(p.id,(select f.owner_user_id from public.families f where f.id=p.family_id));
  select item into strict visible from public.read_family_tree_people(p.family_id) item where item->>'id'=p.id::text;
  delegated:=family_private.profile_permission_active(p.id,auth.uid()) and family_private.basic_profile_row_readable(p.id);
  select * into d from family_private.profile_edit_drafts where person_id=p.id and user_id=auth.uid();
  return jsonb_build_object('base',v,'person',visible,'manage',permitted or delegated,
    'manage_details',permitted,'manage_audience',permitted,
    'can_share_editing',public.family_ring_is_self(p.id) and not coalesce(p.is_deceased,false),
    'audience',case when permitted then jsonb_build_object('scope',coalesce(a.scope,case when unified then 'tree' else 'private' end),'group',g,'unified',unified) end,
    'draft',case when d.revision is not null then jsonb_build_object('base',d.base,'revision',d.revision,'patch',d.patch) end);
end $$;

create or replace function public.commit_family_profile_draft(input_person uuid,input_revision uuid,input_portrait jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare state jsonb; p public.persons%rowtype; n public.persons%rowtype; patch jsonb; updates jsonb:='{}'; audience jsonb;
  k text; v jsonb; prev jsonb; pending text[]:='{}'; applied text[]:='{}'; managed boolean; delegated boolean;
begin
  select * into strict p from public.persons where id=input_person for update;
  state:=public.family_profile_editor(input_person);
  if input_revision is null or (state#>>'{draft,revision}')::uuid is distinct from input_revision then raise exception '下書きが更新されています'; end if;
  if state->>'base' is distinct from state#>>'{draft,base}' then raise exception '元の情報が更新されています。下書きを確認してください'; end if;
  patch:=state#>'{draft,patch}'; managed:=(state->>'manage')::boolean; audience:=patch->'audience';
  delegated:=managed and not (state->>'manage_audience')::boolean;
  if (state#>>'{person,profile_hidden}')='true' then raise insufficient_privilege; end if;
  if delegated and patch?'is_deceased' then raise insufficient_privilege; end if;
  if input_portrait is not null then
    if not managed or not patch?'portrait' then raise insufficient_privilege; end if;
    foreach k in array array['portrait_storage_path','portrait_source_storage_path'] loop
      if not exists(select from storage.objects where bucket_id='family-person-portraits' and name=input_portrait->>k
        and split_part(name,'/',1)=auth.uid()::text and split_part(name,'/',2)=input_person::text) then raise insufficient_privilege; end if;
      updates:=updates||jsonb_build_object(k,input_portrait->k);
    end loop;
  elsif patch?'portrait' then raise exception '人物写真の準備が完了していません'; end if;
  for k,v in select * from jsonb_each(patch-'portrait'-'audience') loop
    prev:=to_jsonb(p)->k;
    if k in ('family_name','given_name','birth_year','death_year') then
      if v is not distinct from prev then continue; end if;
      if v<>'null'::jsonb and (case when k in ('birth_year','death_year') then v::text !~ '^[1-9][0-9]{3}$'
        else jsonb_typeof(v)<>'string' or length(btrim(v#>>'{}')) not between 1 and 100 end) then raise exception '入力値を確認してください'; end if;
      if not delegated and (
        (not managed and not coalesce(p.is_deceased,false) and exists(select from public.user_person_links l where l.person_id=p.id and l.role='self'))
        or (prev<>'null'::jsonb and not exists(select from family_private.profile_reviewers(p.id,k) id where id=auth.uid()))
      ) then
        perform public.request_family_profile_change(p.id,k,prev,v,''); pending:=array_append(pending,k); continue;
      end if;
    elsif k in ('gender','is_deceased','birth_month','birth_day','birth_time','death_month','death_day','birth_historical_date','death_historical_date','family_name_kana','given_name_kana','maiden_name','maiden_name_kana','notes') then
      if not managed then raise insufficient_privilege; end if;
    else raise exception '対象外の項目です'; end if;
    updates:=updates||jsonb_build_object(k,v);
  end loop;
  if updates<>'{}'::jsonb then
    n:=jsonb_populate_record(p,updates);
    if (patch?'birth_historical_date' and 'birth_year'=any(pending)) or
       (patch?'death_historical_date' and 'death_year'=any(pending)) then
      raise exception '旧暦の年月日は、生年・没年を直接編集できる方が保存してください';
    end if;
    if n.birth_year>n.death_year then raise exception '生年と没年を確認してください'; end if;
    update public.persons set family_name=n.family_name,given_name=n.given_name,
      display_name=case when updates ?| array['family_name','given_name'] then coalesce(nullif(concat_ws(' ',n.family_name,n.given_name),''),'名前未登録') else p.display_name end,
      gender=n.gender,is_deceased=n.is_deceased,birth_year=n.birth_year,birth_month=n.birth_month,birth_day=n.birth_day,birth_time=n.birth_time,
      death_year=n.death_year,death_month=n.death_month,death_day=n.death_day,
      birth_historical_date=n.birth_historical_date,death_historical_date=n.death_historical_date,
      family_name_kana=n.family_name_kana,given_name_kana=n.given_name_kana,
      maiden_name=n.maiden_name,maiden_name_kana=n.maiden_name_kana,notes=n.notes,portrait_storage_path=n.portrait_storage_path,
      portrait_source_storage_path=n.portrait_source_storage_path where id=p.id;
    applied:=array(select jsonb_object_keys(updates));
  end if;
  if audience is not null then
    if not (state->>'manage_audience')::boolean then raise insufficient_privilege; end if;
    perform public.set_family_record_audience('profile',p.id,audience->>'scope',(audience->>'group')::uuid);
    if audience->'unified'='true'::jsonb then
      insert into family_private.basic_profile_sharing(person_id) values(p.id) on conflict do nothing;
    end if;
    applied:=array_append(applied,'audience');
  end if;
  if delegated and cardinality(applied)>0 then
    insert into family_private.person_edit_permission_events(person_id,actor_id,editor_id,action,fields)
      values(p.id,auth.uid(),auth.uid(),'profile_edit',applied);
  end if;
  delete from family_private.profile_edit_drafts where person_id=p.id and user_id=auth.uid();
  return jsonb_build_object('applied',applied,'pending',pending);
end $$;

create or replace function family_private.track_profile_field()
returns trigger language plpgsql security definer set search_path='' as $$
declare k text; previous jsonb; proposed jsonb; contributor uuid;
begin
  foreach k in array array['birth_year','death_year','family_name','given_name'] loop
    proposed:=to_jsonb(new)->k;
    previous:=case when tg_op='INSERT' then 'null'::jsonb else to_jsonb(old)->k end;
    if proposed is not distinct from previous then continue; end if;
    if (previous<>'null'::jsonb or (not coalesce(new.is_deceased,false) and exists(
      select from public.user_person_links l where l.person_id=new.id and l.role='self')))
      and auth.uid() is not null and auth.role()='authenticated'
      and not exists(select 1 from family_private.profile_reviewers(new.id,k) reviewer where reviewer=auth.uid())
      and not (family_private.basic_profile_row_readable(new.id) and family_private.profile_permission_active(new.id,auth.uid()))
      then raise exception '変更リクエストを送ってください' using errcode='42501'; end if;
    contributor:=case when previous='null'::jsonb then auth.uid() end;
    insert into family_private.profile_field_contributors(person_id,field_name,registered_by)
      values(new.id,k,contributor) on conflict(person_id,field_name) do update
        set version=family_private.profile_field_contributors.version+1,
          registered_by=case when previous='null'::jsonb then contributor else family_private.profile_field_contributors.registered_by end;
  end loop;
  return new;
end;
$$;

create or replace function family_private.profile_portrait_mode(p public.persons, actor uuid)
returns text language sql stable set search_path='' as $$
  select case
    when not family_private.tree_member(p.family_id,actor)
      or exists(select from family_private.person_dispositions d where d.person_id=p.id) then 'none'
    when exists(select from public.user_person_links l where l.person_id=p.id and l.role='self' and l.user_id=actor) then 'self'
    when actor=auth.uid() and family_private.basic_profile_row_readable(p.id)
      and family_private.profile_permission_active(p.id,actor) then 'family'
    when (not exists(select from public.user_person_links l where l.person_id=p.id and l.role='self')
          and exists(select from public.families f where f.id=p.family_id and f.owner_user_id=actor))
      or exists(
        select from family_private.sharing_groups g
        join family_private.sharing_group_members me on me.group_id=g.id and me.user_id=actor
        where g.family_id=p.family_id and (
          exists(select from family_private.sharing_group_members member
            join public.user_person_links l on l.user_id=member.user_id and l.person_id=p.id and l.role='self'
            where member.group_id=g.id and family_private.tree_member(p.family_id,member.user_id))
          or (not exists(select from public.user_person_links l where l.person_id=p.id and l.role='self')
            and exists(select from family_private.sharing_group_display_people dp where dp.group_id=g.id and dp.person_id=p.id))
        )
      ) then case when not coalesce(p.is_deceased,false)
      and exists(select from public.user_person_links l where l.person_id=p.id and l.role='self')
      then 'propose'
      when family_private.profile_portrait_protected(p) then 'propose' else 'family' end
    else 'none' end;
$$;

create or replace function public.fill_family_basic_field(input_person uuid,input_field text,input_value text)
returns void language plpgsql security definer set search_path='' as $$
declare p public.persons%rowtype; value text:=nullif(btrim(input_value),'');
begin
 select * into p from public.persons where id=input_person for update;
 if not public.family_tree_person_visible(input_person) or not public.family_place_access_allowed()
   then raise exception '権限がありません' using errcode='42501'; end if;
 if exists(select from public.user_person_links l where l.person_id=p.id and l.role='self')
   and not public.family_ring_is_self(p.id)
   and not coalesce(p.is_deceased,false)
   and not (family_private.basic_profile_row_readable(p.id) and family_private.profile_permission_active(p.id,auth.uid()))
   then raise exception '変更リクエストを送ってください' using errcode='42501'; end if;
 if input_field is null or input_field not in ('family_name','given_name','birth_year','death_year') or value is null or length(value)>100
   then raise exception '項目と入力値を確認してください'; end if;
 if to_jsonb(p)->input_field is distinct from 'null'::jsonb then raise exception '既に入力されています。変更リクエストを送ってください'; end if;
 if input_field in ('birth_year','death_year') then
   if value !~ '^[1-9][0-9]{3}$' or (input_field='death_year' and value::int<p.birth_year) or
      (input_field='birth_year' and value::int>p.death_year) then raise exception '生年と没年を確認してください'; end if;
   execute format('update public.persons set %I=$1 where id=$2',input_field) using value::int,input_person;
 else
   execute format('update public.persons set %I=$1,display_name=concat_ws('' '',%s,%s) where id=$2',input_field,
      case when input_field='family_name' then '$1' else 'family_name' end,
      case when input_field='given_name' then '$1' else 'given_name' end) using value,input_person;
 end if;
end;
$$;

commit;
