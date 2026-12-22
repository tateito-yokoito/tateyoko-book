create table public.resume_email_retries (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  return_url text not null,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  last_requested_at timestamptz,
  attempts integer not null default 0
);

alter table public.resume_email_retries enable row level security;
revoke all on public.resume_email_retries from public, anon, authenticated;
grant select, insert, update, delete on public.resume_email_retries to service_role;
create index resume_email_retries_email_idx on public.resume_email_retries (email, expires_at);
create index resume_email_retries_expiry_idx on public.resume_email_retries (expires_at);

create function public.prepare_resume_email_retry(p_email text, p_return_url text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  ticket public.resume_email_retries%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_email, 0));
  if exists (
    select 1 from public.resume_email_retries
    where email = p_email and expires_at > now() + interval '23 hours 59 minutes'
  ) then
    return null;
  end if;

  insert into public.resume_email_retries (email, return_url)
  values (p_email, p_return_url)
  returning * into ticket;

  return jsonb_build_object('id', ticket.id, 'expiresAt', extract(epoch from ticket.expires_at)::bigint);
end;
$$;

create function public.claim_resume_email_retry(p_ticket uuid, p_origin text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  ticket public.resume_email_retries%rowtype;
begin
  select * into ticket from public.resume_email_retries where id = p_ticket and starts_with(return_url, p_origin || '/') for update;

  if not found or ticket.expires_at <= now() or ticket.attempts >= 3 then
    return jsonb_build_object('status', 'unavailable');
  end if;

  if ticket.last_requested_at > now() - interval '1 minute' then
    return jsonb_build_object('status', 'wait');
  end if;

  update public.resume_email_retries
  set attempts = attempts + 1, last_requested_at = now()
  where id = p_ticket;

  return jsonb_build_object('status', 'ready', 'email', ticket.email,
    'returnUrl', ticket.return_url, 'expiresAt', extract(epoch from ticket.expires_at)::bigint);
end;
$$;

revoke all on function public.prepare_resume_email_retry(text, text) from public, anon, authenticated;
revoke all on function public.claim_resume_email_retry(uuid, text) from public, anon, authenticated;
grant execute on function public.prepare_resume_email_retry(text, text) to service_role;
grant execute on function public.claim_resume_email_retry(uuid, text) to service_role;

select cron.schedule('resume-email-retry-cleanup', '19 * * * *',
  'delete from public.resume_email_retries where expires_at <= now()');
