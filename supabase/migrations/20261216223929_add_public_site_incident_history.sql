begin;

create table public.ops_site_incidents (
  id uuid primary key default gen_random_uuid(),
  detected_at timestamptz not null,
  last_failure_at timestamptz not null,
  last_checked_at timestamptz not null,
  failure_count integer not null default 1,
  healthy_since timestamptz,
  recovered_at timestamptz,
  detection_email_at timestamptz,
  recovery_email_at timestamptz
);

create unique index ops_site_incidents_open on public.ops_site_incidents ((true)) where recovered_at is null;
create index ops_site_incidents_latest on public.ops_site_incidents (detected_at desc);

create table public.ops_site_incident_events (
  id bigint generated always as identity primary key,
  incident_id uuid not null references public.ops_site_incidents(id) on delete cascade,
  occurred_at timestamptz not null default now(),
  kind text not null check (kind in ('failed', 'healthy', 'recovered', 'note')),
  cause text,
  user_impact text,
  action_taken text
);
create index ops_site_incident_events_timeline on public.ops_site_incident_events (incident_id, occurred_at desc, id desc);

alter table public.ops_site_incidents enable row level security;
alter table public.ops_site_incident_events enable row level security;
revoke all on public.ops_site_incidents, public.ops_site_incident_events from public, anon, authenticated;
grant select on public.ops_site_incidents, public.ops_site_incident_events to authenticated;
grant select, update on public.ops_site_incidents to service_role;
create policy ops_read_site_incidents on public.ops_site_incidents for select to authenticated
  using ((select public.get_admin_current_role()) in ('owner', 'operator'));
create policy ops_read_site_events on public.ops_site_incident_events for select to authenticated
  using ((select public.get_admin_current_role()) in ('owner', 'operator'));

-- Only the scheduled worker may submit a result. A successful probe after a
-- gap starts a new recovery streak; silence cannot confirm recovery.
create function public.record_ops_site_check(input_checked_at timestamptz, input_reachable boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  latest public.ops_site_incidents%rowtype;
  first_success timestamptz;
  event_kind text;
begin
  if input_checked_at is null or input_reachable is null
     or input_checked_at > now() + interval '10 seconds'
     or input_checked_at < now() - interval '5 minutes' then
    raise exception 'Invalid site check' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.ops_site_incidents/check', 0));
  select * into latest from public.ops_site_incidents order by detected_at desc limit 1;

  if input_checked_at <= latest.last_checked_at then return; end if;
  if latest.id is null or latest.recovered_at is not null then
    if input_reachable then return; end if;
    insert into public.ops_site_incidents (detected_at, last_failure_at, last_checked_at)
      values (input_checked_at, input_checked_at, input_checked_at) returning id into latest.id;
    event_kind := 'failed';
  elsif not input_reachable then
    update public.ops_site_incidents set last_failure_at = input_checked_at, last_checked_at = input_checked_at,
      failure_count = failure_count + 1, healthy_since = null where id = latest.id;
    event_kind := 'failed';
  else
    first_success := case when latest.healthy_since is null
      or input_checked_at - latest.last_checked_at > interval '150 seconds'
      then input_checked_at else latest.healthy_since end;
    event_kind := case when input_checked_at - first_success >= interval '30 seconds' then 'recovered' else 'healthy' end;
    update public.ops_site_incidents set last_checked_at = input_checked_at, healthy_since = first_success,
      recovered_at = case when event_kind = 'recovered' then input_checked_at end where id = latest.id;
  end if;

  insert into public.ops_site_incident_events (incident_id, occurred_at, kind)
    values (latest.id, input_checked_at, event_kind);
end;
$$;

create function public.add_ops_site_incident_note(input_incident_id uuid, input_cause text, input_user_impact text, input_action_taken text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(public.get_admin_current_role(), '') not in ('owner', 'operator') then
    raise exception 'Operations access required' using errcode = '42501';
  end if;
  if greatest(length(input_cause), length(input_user_impact), length(input_action_taken)) > 1000
     or coalesce(nullif(btrim(input_cause), ''), nullif(btrim(input_user_impact), ''), nullif(btrim(input_action_taken), '')) is null then
    raise exception 'Invalid investigation note' using errcode = '22023';
  end if;
  insert into public.ops_site_incident_events (incident_id, kind, cause, user_impact, action_taken)
    values (input_incident_id, 'note', nullif(btrim(input_cause), ''),
      nullif(btrim(input_user_impact), ''), nullif(btrim(input_action_taken), ''));
end;
$$;

revoke all on function public.record_ops_site_check(timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.record_ops_site_check(timestamptz, boolean) to service_role;
revoke all on function public.add_ops_site_incident_note(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.add_ops_site_incident_note(uuid, text, text, text) to authenticated;
notify pgrst, 'reload schema';
commit;
