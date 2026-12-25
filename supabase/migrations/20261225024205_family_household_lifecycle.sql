begin;

create table family_private.household_archives (
  family_id uuid primary key references public.families(id) on delete cascade,
  archived_at timestamptz not null default now(),
  archived_by uuid not null references auth.users(id),
  remaining_owned bigint not null check (remaining_owned>=0)
);
create table family_private.household_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved','declined')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id)
);
create unique index household_pending_deletion_request
  on family_private.household_deletion_requests(family_id,requested_by) where status='pending';
create index household_deletion_request_actor on family_private.household_deletion_requests(requested_by,created_at);
alter table family_private.household_archives enable row level security;
alter table family_private.household_deletion_requests enable row level security;
revoke all on family_private.household_archives,family_private.household_deletion_requests from public,anon,authenticated;

create function family_private.household_is_open(input_family uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select not exists(select 1 from family_private.household_archives a where a.family_id=input_family);
$$;
revoke all on function family_private.household_is_open(uuid) from public,anon,authenticated;
grant execute on function family_private.household_is_open(uuid) to authenticated;

create or replace function family_private.joined_household(input_family_id uuid, actor uuid)
returns boolean language sql stable security definer set search_path = pg_catalog,public as $$
  select family_private.household_is_open(input_family_id) and exists (
    select 1 from public.family_memberships m
    join family_private.household_invites i on i.family_id=m.family_id
      and i.person_id=m.person_id and i.accepted_by=m.user_id
      and i.include_family and i.accepted_at is not null
    where m.family_id=input_family_id and m.user_id=actor and m.status='active');
$$;

create or replace function family_private.household_recipient_matches(inv family_private.household_invites, actor uuid)
returns boolean language sql stable security definer set search_path = pg_catalog,public as $$
  select family_private.household_is_open(inv.family_id) and actor is not null and actor<>inv.issuer_id and (
    case when inv.line_verification is not null then inv.recipient_user_id=actor
      and inv.line_recipient_subject=family_private.household_line_subject(actor)
    else inv.recipient_user_id=actor or (inv.recipient_user_id is null and exists (
      select 1 from auth.users u where u.id=actor and u.email_confirmed_at is not null
        and extensions.hmac(convert_to(lower(btrim(u.email)),'UTF8'),
          (select value from family_private.secret),'sha256')=inv.email_hash)) end);
$$;

create or replace function family_private.tree_member(tree uuid, actor uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select actor is not null and family_private.household_is_open(tree) and (
    exists(select 1 from public.families f where f.id=tree and f.owner_user_id=actor)
    or family_private.joined_household(tree,actor));
$$;

create or replace function public.list_family_place_households()
returns table (id uuid, name text, can_manage boolean)
language sql stable security definer set search_path = pg_catalog,public as $$
  select f.id,f.name,f.owner_user_id=auth.uid() from public.families f
  where public.family_place_access_allowed()
    and family_private.tree_member(f.id,auth.uid())
  order by (f.owner_user_id=auth.uid()) desc, f.created_at, f.id;
$$;

create policy archived_household_guard on public.families as restrictive
  for all to authenticated using (family_private.household_is_open(id))
  with check (family_private.household_is_open(id));
create policy archived_household_people_guard on public.persons as restrictive
  for all to authenticated using (family_private.household_is_open(family_id))
  with check (family_private.household_is_open(family_id));
create policy archived_household_relations_guard on public.family_person_relations as restrictive
  for all to authenticated using (family_private.household_is_open(family_id))
  with check (family_private.household_is_open(family_id));
create policy archived_household_people_facts_guard on public.family_person_profile_facts as restrictive
  for all to authenticated using (family_private.household_is_open(family_id))
  with check (family_private.household_is_open(family_id));

create or replace function public.ensure_family_place_home(input_family_name text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); result uuid;
begin
  if not public.family_place_access_allowed() then
    raise exception 'Family place access is not granted' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtext(actor::text));
  select f.id into result from public.families f
    where f.owner_user_id=actor and family_private.household_is_open(f.id)
    order by f.created_at,f.id limit 1;
  if result is null then
    insert into public.families(owner_user_id,name)
    values(actor,coalesce(nullif(trim(input_family_name),''),'家族の場所'))
    returning id into result;
  end if;
  return result;
end;
$$;

create or replace function family_private.reserve_family_tree_creation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.owner_user_id is null then return new; end if;
  if auth.uid() is not null and exists(select from auth.users where id=auth.uid() and is_anonymous)
    then raise exception 'ログインしてから家系図を作成してください。' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtext(new.owner_user_id::text));
  insert into family_private.family_tree_creation_history (creator_id) values(new.owner_user_id)
    on conflict do nothing;
  if not found and (
    not exists(select from public.families f join family_private.household_archives a on a.family_id=f.id
      where f.owner_user_id=new.owner_user_id)
    or exists(select from public.families f where f.owner_user_id=new.owner_user_id and family_private.household_is_open(f.id))
  ) then
    raise exception '自分で作成できる家系図は1つです。別の家系図への参加は招待から行えます。' using errcode='PT409';
  end if;
  return new;
end;
$$;

-- BOOK, records and uploaded media can have independent readers or references.
-- Preserve them and require a separate disposition before this operation.
create function family_private.household_archive_block(input_family uuid)
returns text language sql stable security definer set search_path='' as $$
  select case
    when exists(select 1 from public.book_projects p where p.family_id=input_family
      or exists(select 1 from public.persons person where person.id=p.subject_person_id
        and person.family_id=input_family)) then 'book'
    when exists(select 1 from public.family_record_assets r where r.family_id=input_family)
      or exists(select 1 from public.family_timeline_photos p where p.family_id=input_family)
      or exists(select 1 from public.family_free_stories s where s.family_id=input_family)
      or exists(select 1 from public.persons p where p.family_id=input_family
        and p.portrait_storage_path is not null) then 'media'
    else null
  end;
$$;
revoke all on function family_private.household_archive_block(uuid) from public,anon,authenticated;

create function public.family_household_management()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'active', coalesce((select jsonb_agg(jsonb_build_object(
      'id',h.id,'block',case when h.can_manage then family_private.household_archive_block(h.id) end))
      from public.list_family_place_households() h), '[]'::jsonb),
    'archived', coalesce((select jsonb_agg(jsonb_build_object(
      'id',f.id,'name',f.name,'restore_until',a.archived_at+interval '30 days')
      order by a.archived_at desc)
      from family_private.household_archives a join public.families f on f.id=a.family_id
      where f.owner_user_id=auth.uid() and a.archived_at+interval '30 days'>now()), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(jsonb_build_object(
      'id',r.id,'family_id',f.id,'name',f.name,'status',r.status,'can_decide',f.owner_user_id=auth.uid(),
      'block',case when r.status='pending' and f.owner_user_id=auth.uid()
        then family_private.household_archive_block(f.id) end)
      order by r.created_at desc)
      from family_private.household_deletion_requests r join public.families f on f.id=r.family_id
      where (f.owner_user_id=auth.uid() or r.requested_by=auth.uid())
        and (r.status='pending' or r.decided_at>now()-interval '30 days')), '[]'::jsonb)
  )
  where public.family_place_access_allowed();
$$;
revoke all on function public.family_household_management() from public,anon,authenticated;
grant execute on function public.family_household_management() to authenticated;

create function public.manage_family_household(input_family uuid, input_action text,
  input_request uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); owner_id uuid; pending family_private.household_deletion_requests%rowtype;
  archived family_private.household_archives%rowtype; blocked text;
begin
  if not public.family_place_access_allowed() then raise insufficient_privilege; end if;
  select f.owner_user_id into owner_id from public.families f where f.id=input_family;
  if owner_id is null then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtext(owner_id::text));
  perform 1 from public.families f where f.id=input_family and f.owner_user_id=owner_id for update;
  if not found then raise insufficient_privilege; end if;

  if input_action='restore' then
    if owner_id<>actor then raise insufficient_privilege; end if;
    select * into archived from family_private.household_archives a where a.family_id=input_family
      and a.archived_at+interval '30 days'>now();
    if not found then raise exception '復元できる期間を過ぎています'; end if;
    if (select count(*) from public.families f where f.owner_user_id=actor
      and family_private.household_is_open(f.id))>archived.remaining_owned
    then raise exception '新しく作った家系図があります。復元するには先にそちらを整理してください。'; end if;
    delete from family_private.household_archives a where a.family_id=input_family;
    return;
  end if;

  if not family_private.household_is_open(input_family) then raise insufficient_privilege; end if;
  if input_action='request' then
    if owner_id=actor or not family_private.joined_household(input_family,actor) then
      raise insufficient_privilege;
    end if;
    insert into family_private.household_deletion_requests(family_id,requested_by)
      values(input_family,actor) on conflict (family_id,requested_by) where status='pending' do nothing;
    return;
  end if;

  if owner_id<>actor or input_action is null or input_action not in ('delete','approve','decline') then
    raise insufficient_privilege;
  end if;
  if input_action in ('approve','decline') then
    select * into pending from family_private.household_deletion_requests r
      where r.id=input_request and r.family_id=input_family and r.status='pending' for update;
    if not found then raise exception 'このリクエストはすでに処理されています'; end if;
    if input_action='decline' then
      update family_private.household_deletion_requests set status='declined',decided_at=now(),decided_by=actor
        where id=pending.id;
      return;
    end if;
    if not family_private.joined_household(input_family,pending.requested_by) then
      raise exception '現在の参加者からのリクエストを選んでください';
    end if;
  end if;

  blocked:=family_private.household_archive_block(input_family);
  if blocked='book' then raise exception 'BOOKが紐づく家系図です。削除の前にサポートへご相談ください。'; end if;
  if blocked='media' then raise exception '記録や写真などがある家系図です。削除の前にサポートへご相談ください。'; end if;
  insert into family_private.household_archives(family_id,archived_by,remaining_owned)
    select input_family,actor,count(*) from public.families f where f.owner_user_id=actor
      and f.id<>input_family and family_private.household_is_open(f.id);
  update family_private.household_deletion_requests set status='approved',decided_at=now(),decided_by=actor
    where family_id=input_family and status='pending';
end;
$$;
revoke all on function public.manage_family_household(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.manage_family_household(uuid,text,uuid) to authenticated;

commit;
