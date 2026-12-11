begin;
-- Keep sensitive values and recipient identity out of PostgREST table reads.
create table family_private.profile_change_requests (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  person_id uuid not null references public.persons(id),
  field_name text not null check (field_name in ('birth_year','death_year','family_name','given_name')),
  before_version bigint not null,
  before_value jsonb not null,
  after_value jsonb not null,
  reason text not null check(length(reason)<=1000),
  requested_by uuid not null references auth.users(id),
  requested_at timestamptz not null default now(),
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  applied_at timestamptz,
  status text not null default 'pending' check (status in ('pending','applied','denied','stale','cancelled'))
);
create table family_private.profile_field_contributors (
  person_id uuid not null references public.persons(id),
  field_name text not null,
  version bigint not null default 1,
  registered_by uuid references auth.users(id),
  primary key(person_id,field_name)
);
create table family_private.family_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id),
  request_id uuid not null references family_private.profile_change_requests(id),
  event text not null check(event in ('requested','applied','denied','stale','cancelled')),
  created_at timestamptz not null default now(),
  delivery_status text not null default 'pending' check(delivery_status in ('pending','sending','sent','unavailable','failed')),
  delivery_channel text check(delivery_channel in ('line','email')),
  attempt_count integer not null default 0,
  retry_at timestamptz not null default now(),
  provider_ref text,
  unique(recipient_id,request_id,event)
);
create index family_notifications_due on family_private.family_notifications(retry_at) where delivery_status in ('pending','sending');
create index family_changes_person on family_private.profile_change_requests(person_id,requested_at);
alter table family_private.profile_change_requests enable row level security;
alter table family_private.profile_field_contributors enable row level security;
alter table family_private.family_notifications enable row level security;
revoke all on family_private.profile_change_requests,family_private.profile_field_contributors,
 family_private.family_notifications from public,anon,authenticated;

create function family_private.profile_reviewers(target uuid, field_key text)
returns setof uuid language sql stable security definer set search_path='' as $$
  select l.user_id from public.user_person_links l where l.person_id=target and l.role='self'
  union
  select c.registered_by from family_private.profile_field_contributors c
    where c.person_id=target and c.registered_by is not null and c.field_name=field_key and not exists(
      select 1 from public.user_person_links l where l.person_id=target and l.role='self');
$$;

create function family_private.track_profile_field()
returns trigger language plpgsql security definer set search_path='' as $$
declare k text; previous jsonb; proposed jsonb; contributor uuid;
begin
  foreach k in array array['birth_year','death_year','family_name','given_name'] loop
    proposed:=to_jsonb(new)->k;
    previous:=case when tg_op='INSERT' then 'null'::jsonb else to_jsonb(old)->k end;
    if proposed is not distinct from previous then continue; end if;
    if previous<>'null'::jsonb and auth.uid() is not null and auth.role()='authenticated'
      and not exists(select 1 from family_private.profile_reviewers(new.id,k) reviewer where reviewer=auth.uid())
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
revoke all on function family_private.track_profile_field() from public,anon,authenticated;
create trigger family_track_profile_field after insert or update of birth_year,death_year,family_name,given_name
 on public.persons for each row execute function family_private.track_profile_field();

create function public.request_family_profile_change(input_person uuid,input_field text,input_before jsonb,input_after jsonb,input_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare p public.persons%rowtype; req uuid;
begin
  if input_field is null or input_field not in ('birth_year','death_year','family_name','given_name')
    or input_after is null or input_before is null or input_before=input_after
    or (input_after <> 'null'::jsonb and case when input_field in ('birth_year','death_year') then
      jsonb_typeof(input_after)<>'number' or input_after::text !~ '^[1-9][0-9]{3}$'
      else jsonb_typeof(input_after)<>'string' or length(btrim(input_after#>>'{}')) not between 1 and 100 end)
    then raise exception '変更内容を確認してください'; end if;
  select * into p from public.persons where id=input_person for update;
  if p.id is null or not family_private.tree_member(p.family_id,auth.uid())
    or (public.family_person_managed(p.id) and not public.family_person_creator(p.id)) then
    raise exception '閲覧権限がありません' using errcode='42501'; end if;
  if to_jsonb(p)->input_field is distinct from input_before then raise exception '元の情報が更新されました'; end if;
  insert into family_private.profile_change_requests(family_id,person_id,field_name,before_version,before_value,after_value,reason,requested_by)
    values(p.family_id,p.id,input_field,coalesce((select version from family_private.profile_field_contributors where person_id=p.id and field_name=input_field),0),input_before,input_after,btrim(coalesce(input_reason,'')),auth.uid()) returning id into req;
  insert into family_private.family_notifications(recipient_id,request_id,event)
    select reviewer,req,'requested' from family_private.profile_reviewers(p.id,input_field) reviewer
    where reviewer<>auth.uid() and family_private.tree_member(p.family_id,reviewer);
  return req;
end;
$$;

create function public.family_profile_change(input_request uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select to_jsonb(r) from family_private.profile_change_requests r where r.id=input_request
    and family_private.tree_member(r.family_id,auth.uid())
    and (r.requested_by=auth.uid() or auth.uid() in(select family_private.profile_reviewers(r.person_id,r.field_name)));
$$;

create function public.decide_family_profile_change(input_request uuid,input_approve boolean)
returns text language plpgsql security definer set search_path='' as $$
declare r family_private.profile_change_requests%rowtype; p public.persons%rowtype; outcome text;
begin
  select * into r from family_private.profile_change_requests where id=input_request for update;
  if r.id is null or input_approve is null or r.requested_by=auth.uid()
    or not family_private.tree_member(r.family_id,auth.uid())
    or auth.uid() not in(select family_private.profile_reviewers(r.person_id,r.field_name))
    then raise exception '承認権限がありません' using errcode='42501'; end if;
  if r.status<>'pending' then return r.status; end if;
  select * into p from public.persons where id=r.person_id and family_id=r.family_id for update;
  if not input_approve then outcome:='denied';
  elsif p.id is null or not family_private.tree_member(r.family_id,r.requested_by)
    or (public.family_person_managed(p.id) and not public.family_person_creator(p.id))
    or coalesce((select version from family_private.profile_field_contributors where person_id=p.id and field_name=r.field_name),0)<>r.before_version
    or to_jsonb(p)->r.field_name is distinct from r.before_value then outcome:='stale';
  else
    if r.field_name in ('birth_year','death_year') then
      execute format('update public.persons set %I=$1 where id=$2',r.field_name)
        using (r.after_value#>>'{}')::int,r.person_id;
    else
      execute format('update public.persons set %I=$1, display_name=coalesce(nullif(concat_ws('' '',%s,%s),''''),''名前未登録'') where id=$2',
        r.field_name,case when r.field_name='family_name' then '$1' else 'family_name' end,
        case when r.field_name='given_name' then '$1' else 'given_name' end) using r.after_value#>>'{}',r.person_id;
    end if;
    outcome:='applied';
  end if;
  update family_private.profile_change_requests set decided_at=now(),decided_by=auth.uid(),status=outcome,
    applied_at=case when outcome='applied' then now() end where id=r.id;
  insert into family_private.family_notifications(recipient_id,request_id,event) values(r.requested_by,r.id,outcome);
  return outcome;
end;
$$;

create function public.list_family_change_notifications()
returns table(request_id uuid,event text,created_at timestamptz)
language sql stable security definer set search_path='' as $$
  select n.request_id,n.event,n.created_at from family_private.family_notifications n
    where n.recipient_id=auth.uid() and public.family_profile_change(n.request_id) is not null
    order by n.created_at desc limit 100;
$$;
revoke all on function family_private.profile_reviewers(uuid,text) from public,anon,authenticated;
revoke all on function public.request_family_profile_change(uuid,text,jsonb,jsonb,text),public.family_profile_change(uuid),
 public.decide_family_profile_change(uuid,boolean),public.list_family_change_notifications() from public,anon;
grant execute on function public.request_family_profile_change(uuid,text,jsonb,jsonb,text),public.family_profile_change(uuid),
 public.decide_family_profile_change(uuid,boolean),public.list_family_change_notifications() to authenticated;
commit;
