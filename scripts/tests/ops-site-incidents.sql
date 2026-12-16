-- Run in isolated TEST. The synthetic incident is rolled back.
begin;
do $$
declare
  clock timestamptz := now();
  detected uuid;
begin
  if exists (select from public.ops_site_incidents) then
    raise exception 'Use an empty isolated TEST site incident table';
  end if;
  perform public.record_ops_site_check(clock - interval '280 seconds', false);
  perform public.record_ops_site_check(clock - interval '260 seconds', false);
  perform public.record_ops_site_check(clock - interval '260 seconds', false);
  perform public.record_ops_site_check(clock - interval '244 seconds', true);
  perform public.record_ops_site_check(clock - interval '65 seconds', true);
  select id into strict detected from public.ops_site_incidents
    where failure_count = 2 and recovered_at is null and healthy_since = clock - interval '65 seconds';
  perform public.record_ops_site_check(clock - interval '30 seconds', true);
  perform public.record_ops_site_check(clock - interval '40 seconds', false);
  perform public.record_ops_site_check(clock, true);
  if not exists (select from public.ops_site_incidents
      where id = detected and detected_at = clock - interval '280 seconds'
        and last_failure_at = clock - interval '260 seconds'
        and recovered_at = clock - interval '30 seconds') then
    raise exception 'Recovery requires two consecutive observations and preserves detection';
  end if;
  if (select array_agg(kind order by occurred_at) from public.ops_site_incident_events
      where incident_id = detected) is distinct from array['failed','failed','healthy','healthy','recovered'] then
    raise exception 'Unexpected timeline or duplicate observation';
  end if;
end $$;
select true as site_incident_regression_passed;
rollback;
