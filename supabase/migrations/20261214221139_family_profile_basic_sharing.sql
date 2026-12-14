begin;

-- Existing profiles retain their original visibility until a manager chooses a
-- single scope. New profiles enter the unified model without a backfill.
create table family_private.basic_profile_sharing (
  person_id uuid primary key references public.persons(id) on delete cascade
);
alter table family_private.basic_profile_sharing enable row level security;
revoke all on family_private.basic_profile_sharing from public, anon, authenticated;

create function family_private.initialize_basic_profile_sharing()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into family_private.basic_profile_sharing(person_id) values(new.id);
  return new;
end;
$$;
create trigger initialize_basic_profile_sharing after insert on public.persons
for each row execute function family_private.initialize_basic_profile_sharing();

create function family_private.profile_manager(input_person uuid, owner_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and
    (public.family_ring_is_self(input_person) or (owner_id=auth.uid() and not exists(
      select 1 from public.user_person_links l where l.person_id=input_person and l.role='self')));
$$;

-- Restrict raw profile reads in addition to the family-tree projection.
create function family_private.basic_profile_row_readable(input_person uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and not exists(
    select from family_private.basic_profile_sharing b
    join public.persons p on p.id=b.person_id
    join public.families f on f.id=p.family_id
    left join family_private.record_audiences a on a.profile_id=p.id
    where b.person_id=input_person and not (
      family_private.profile_manager(p.id,f.owner_user_id) or
      (family_private.tree_member(p.family_id,auth.uid()) and
        (a.id is null or coalesce(family_private.audience_allows(a),false)))
    )
  );
$$;
create policy unified_basic_profile_read on public.persons as restrictive for select to authenticated
using (family_private.basic_profile_row_readable(id));

-- Keep the previous storage rules for legacy profiles. For a unified profile
-- the crop follows the chosen scope and only managers may access the source.
create function family_private.unified_portrait_allowed(input_path text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select from public.persons p
    join family_private.basic_profile_sharing b on b.person_id=p.id
    join public.families f on f.id=p.family_id
    left join family_private.record_audiences a on a.profile_id=p.id
    where p.id=case when split_part(input_path,'/',2) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      then split_part(input_path,'/',2)::uuid end
      and (p.portrait_storage_path=input_path or p.portrait_source_storage_path=input_path)
      and auth.uid() is not null
      and family_private.tree_member(p.family_id,auth.uid())
      and not exists(select from family_private.person_dispositions d where d.person_id=p.id)
      and (family_private.profile_manager(p.id,f.owner_user_id) or (
        p.portrait_storage_path=input_path and p.portrait_source_storage_path is distinct from input_path and
        (a.id is null or coalesce(family_private.audience_allows(a),false))))
  );
$$;

create function family_private.portrait_outside_unified_profile(input_path text)
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and not exists (
    select from public.persons p
    join family_private.basic_profile_sharing b on b.person_id=p.id
    where p.id=case when split_part(input_path,'/',2) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      then split_part(input_path,'/',2)::uuid end
      and (p.portrait_storage_path=input_path or p.portrait_source_storage_path=input_path)
  );
$$;
create policy unified_portrait_read on storage.objects for select to authenticated
using (bucket_id='family-person-portraits' and family_private.unified_portrait_allowed(name)
  and not storage.allow_any_operation(array['object.sign','object.sign_many']));
create policy unified_portrait_read_guard on storage.objects as restrictive for select to authenticated
using (bucket_id<>'family-person-portraits' or family_private.portrait_outside_unified_profile(name)
  or (family_private.unified_portrait_allowed(name)
    and not storage.allow_any_operation(array['object.sign','object.sign_many'])));

revoke all on function family_private.initialize_basic_profile_sharing(),
  family_private.profile_manager(uuid,uuid),family_private.basic_profile_row_readable(uuid),
  family_private.unified_portrait_allowed(text),family_private.portrait_outside_unified_profile(text)
from public,anon,authenticated;
grant execute on function family_private.basic_profile_row_readable(uuid),
  family_private.unified_portrait_allowed(text),family_private.portrait_outside_unified_profile(text) to authenticated;

create or replace function family_private.read_family_tree_people(input_family uuid)
returns setof jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'id',p.id,'family_id',p.family_id,'display_name',case when sharing.unified and not sharing.allowed then '非公開の人物' else p.display_name end,
    'created_at',p.created_at,'profile_hidden',sharing.unified and not sharing.allowed,
    'profile_read_only',public.family_person_managed(p.id) and not public.family_person_creator(p.id),
    'book_in_production',exists (
      select 1 from public.book_projects b
      where b.family_id=p.family_id and b.subject_person_id=p.id and b.project_type='koebook'
        and b.status='active' and b.access_status in ('paid','zero_paid','gifted','legacy')
        and not exists (select 1 from public.book_work_manifests w
          where w.book_project_id=b.id and w.confirmed_at is not null)
        and not exists (select 1 from public.voice_publications v
          where v.book_project_id=b.id and v.status='published')
    ))
    || case when not sharing.unified or sharing.allowed then jsonb_build_object(
      'given_name',p.given_name,'family_name',p.family_name,
      'birth_year',p.birth_year,'death_year',p.death_year,'is_deceased',p.is_deceased,
      'portrait_storage_path',p.portrait_storage_path,'gender',p.gender)
    else '{}'::jsonb end
    || case when sharing.allowed then jsonb_build_object(
      'birth_month',p.birth_month,'birth_day',p.birth_day,'birth_time',p.birth_time,
      'death_month',p.death_month,'death_day',p.death_day,'notes',p.notes,
      'family_name_kana',p.family_name_kana,'given_name_kana',p.given_name_kana,
      'maiden_name',p.maiden_name,'maiden_name_kana',p.maiden_name_kana)
    else '{}'::jsonb end
    || case when sharing.manager or (not sharing.unified and f.owner_user_id=auth.uid())
      then jsonb_build_object('portrait_source_storage_path',p.portrait_source_storage_path)
      else '{}'::jsonb end
  from public.persons p join public.families f on f.id=p.family_id
  left join family_private.record_audiences a on a.profile_id=p.id
  left join family_private.basic_profile_sharing b on b.person_id=p.id
  cross join lateral (
    select family_private.profile_manager(p.id,f.owner_user_id) manager
  ) rights
  cross join lateral (
    select b.person_id is not null unified, rights.manager,
      rights.manager or case when b.person_id is not null and a.id is null then true
        else coalesce(family_private.audience_allows(a),false) end allowed
  ) sharing
  where p.family_id=input_family and family_private.tree_member(input_family,auth.uid())
  order by p.created_at,p.id;
$$;

create or replace function public.list_family_sharing_groups(input_family uuid)
returns table(id uuid,name text,is_admin boolean,members jsonb)
language sql stable security definer set search_path='' as $$
  select g.id,g.name,me.is_admin,(
    select jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(p.display_name,'参加者'),
      'is_admin',m.is_admin) order by m.joined_at,m.user_id)
    from family_private.sharing_group_members m
    left join public.family_memberships fm on fm.family_id=g.family_id and fm.user_id=m.user_id and fm.status='active'
    left join public.persons p on p.id=fm.person_id and p.family_id=g.family_id and family_private.basic_profile_row_readable(p.id)
    where m.group_id=g.id and family_private.tree_member(g.family_id,m.user_id))
  from family_private.sharing_groups g join family_private.sharing_group_members me on me.group_id=g.id
  where g.family_id=input_family and me.user_id=auth.uid() and family_private.tree_member(input_family,auth.uid())
  order by g.is_initial desc,g.created_at,g.id;
$$;

create or replace function public.family_profile_editor(input_person uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p public.persons%rowtype; v text; permitted boolean; a family_private.record_audiences%rowtype;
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
  select * into d from family_private.profile_edit_drafts where person_id=p.id and user_id=auth.uid();
  return jsonb_build_object('base',v,'person',visible,'manage',permitted,
    'audience',case when permitted then jsonb_build_object('scope',coalesce(a.scope,case when unified then 'tree' else 'private' end),'group',g,'unified',unified) end,
    'draft',case when d.revision is not null then jsonb_build_object('base',d.base,'revision',d.revision,'patch',d.patch) end);
end $$;

create or replace function public.commit_family_profile_draft(input_person uuid,input_revision uuid,input_portrait jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare state jsonb; p public.persons%rowtype; n public.persons%rowtype; patch jsonb; updates jsonb:='{}'; audience jsonb;
  k text; v jsonb; prev jsonb; pending text[]:='{}'; applied text[]:='{}'; managed boolean;
begin
  select * into strict p from public.persons where id=input_person for update;
  state:=public.family_profile_editor(input_person);
  if input_revision is null or (state#>>'{draft,revision}')::uuid is distinct from input_revision then raise exception '下書きが更新されています'; end if;
  if state->>'base' is distinct from state#>>'{draft,base}' then raise exception '元の情報が更新されています。下書きを確認してください'; end if;
  patch:=state#>'{draft,patch}'; managed:=(state->>'manage')::boolean; audience:=patch->'audience';
  if (state#>>'{person,profile_hidden}')='true' then raise insufficient_privilege; end if;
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
      if prev<>'null'::jsonb and not exists(select from family_private.profile_reviewers(p.id,k) id where id=auth.uid()) then
        perform public.request_family_profile_change(p.id,k,prev,v,''); pending:=array_append(pending,k); continue;
      end if;
    elsif k in ('gender','is_deceased','birth_month','birth_day','birth_time','death_month','death_day','family_name_kana','given_name_kana','maiden_name','maiden_name_kana','notes') then
      if not managed then raise insufficient_privilege; end if;
    else raise exception '対象外の項目です'; end if;
    updates:=updates||jsonb_build_object(k,v);
  end loop;
  if updates<>'{}'::jsonb then
    n:=jsonb_populate_record(p,updates);
    if n.birth_year>n.death_year then raise exception '生年と没年を確認してください'; end if;
    update public.persons set family_name=n.family_name,given_name=n.given_name,
      display_name=case when updates ?| array['family_name','given_name'] then coalesce(nullif(concat_ws(' ',n.family_name,n.given_name),''),'名前未登録') else p.display_name end,
      gender=n.gender,is_deceased=n.is_deceased,birth_year=n.birth_year,birth_month=n.birth_month,birth_day=n.birth_day,birth_time=n.birth_time,
      death_year=n.death_year,death_month=n.death_month,death_day=n.death_day,family_name_kana=n.family_name_kana,given_name_kana=n.given_name_kana,
      maiden_name=n.maiden_name,maiden_name_kana=n.maiden_name_kana,notes=n.notes,portrait_storage_path=n.portrait_storage_path,
      portrait_source_storage_path=n.portrait_source_storage_path where id=p.id;
    applied:=array(select jsonb_object_keys(updates));
  end if;
  if audience is not null then
    if not managed then raise insufficient_privilege; end if;
    perform public.set_family_record_audience('profile',p.id,audience->>'scope',(audience->>'group')::uuid);
    if audience->'unified'='true'::jsonb then
      insert into family_private.basic_profile_sharing(person_id) values(p.id) on conflict do nothing;
    end if;
    applied:=array_append(applied,'audience');
  end if;
  delete from family_private.profile_edit_drafts where person_id=p.id and user_id=auth.uid();
  return jsonb_build_object('applied',applied,'pending',pending);
end $$;

commit;
