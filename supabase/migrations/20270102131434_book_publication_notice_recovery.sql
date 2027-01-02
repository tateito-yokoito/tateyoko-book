begin;

create function public.claim_book_publication_notice_retry(
  input_order_id uuid,
  input_publication_id uuid,
  input_failed_attempt_at timestamptz,
  input_actor uuid,
  input_reason text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  attempted_at timestamptz;
  retry_id uuid := gen_random_uuid();
  reason text := btrim(input_reason);
begin
  if auth.role() is distinct from 'service_role' or not exists (
    select 1 from public.admin_users
    where user_id = input_actor and is_active and role in ('owner', 'operator')
  ) then
    raise insufficient_privilege;
  end if;
  if input_failed_attempt_at is null or coalesce(length(reason), 0) not between 1 and 500 then
    raise exception 'A failed attempt and confirmation evidence are required' using errcode = '22023';
  end if;

  update public.book_ops_cases as c
    set publication_notice_state = 'sending',
        publication_notice_attempted_at = greatest(clock_timestamp(), input_failed_attempt_at + interval '1 microsecond'),
        publication_notice_error = null
    where c.order_id = input_order_id
      and c.status in ('approved', 'print_ready', 'ordered', 'printing', 'shipped', 'delivered')
      and c.publication_notice_state = 'failed'
      and c.publication_notice_attempted_at = input_failed_attempt_at
      and c.publication_notice_sent_at is null
      and c.approved_revision_id = c.current_revision_id
      and c.approved_revision_id = c.proof_revision_id
      and exists (
        select 1 from public.book_production_jobs j
        join public.voice_publications p on p.id = j.publication_id
        where j.order_id = c.order_id and p.id = input_publication_id
          and j.book_project_id = c.book_project_id and p.book_project_id = c.book_project_id
          and p.status = 'published'
          and p.snapshot_metadata ->> 'revisionId' = c.approved_revision_id::text
      )
    returning c.publication_notice_attempted_at into attempted_at;
  if not found then return null; end if;

  insert into public.book_ops_events(order_id, event_type, note, actor_user_id)
    values (input_order_id, 'publication_notice_retry', reason, input_actor);

  return jsonb_build_object('attemptedAt', attempted_at, 'retryId', retry_id);
end;
$$;

revoke all on function public.claim_book_publication_notice_retry(uuid,uuid,timestamptz,uuid,text)
  from public,anon,authenticated;
grant execute on function public.claim_book_publication_notice_retry(uuid,uuid,timestamptz,uuid,text) to service_role;

commit;
