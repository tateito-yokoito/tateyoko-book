begin;

alter table public.ops_site_incidents add column first_viewed_at timestamptz;
create index ops_site_incidents_unread on public.ops_site_incidents (detected_at desc)
  where first_viewed_at is null;

-- A successful detail view acknowledges the alert for the operations team.
create function public.mark_ops_site_incident_seen(input_incident_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(public.get_admin_current_role(), '') not in ('owner', 'operator') then
    raise exception 'Operations access required' using errcode = '42501';
  end if;
  update public.ops_site_incidents set first_viewed_at = now()
    where id = input_incident_id and first_viewed_at is null;
end;
$$;

revoke all on function public.mark_ops_site_incident_seen(uuid) from public, anon, authenticated;
grant execute on function public.mark_ops_site_incident_seen(uuid) to authenticated;
notify pgrst, 'reload schema';

commit;
