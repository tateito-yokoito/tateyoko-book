begin;
-- Only an operator can enable a recipient. The scheduled request contains no
-- notification IDs, contact details or reusable credentials.
create table family_private.delivery_clock (
  singleton boolean primary key check(singleton),
  signing_key bytea not null default extensions.gen_random_bytes(32),
  endpoint text check(endpoint in (
    'https://wquxjeqkumossjxehdop.supabase.co/functions/v1/deliver-family-change/tick',
    'https://zpswxefgfabzvxdbtyvq.supabase.co/functions/v1/deliver-family-change/tick')),
  consumed_at bigint not null default 0
);
create table family_private.delivery_clock_recipients (
  recipient_id uuid primary key references auth.users(id),
  family_id uuid not null references public.families(id),
  verified_email text not null
);
alter table family_private.delivery_clock enable row level security;
alter table family_private.delivery_clock_recipients enable row level security;
revoke all on family_private.delivery_clock, family_private.delivery_clock_recipients from public,anon,authenticated,service_role;
insert into family_private.delivery_clock(singleton) values(true);

create function family_private.tick_family_delivery() returns void
language plpgsql security invoker set search_path='' as $$
declare cfg family_private.delivery_clock; stamp bigint;
begin
  select * into strict cfg from family_private.delivery_clock;
  if cfg.endpoint is null or not exists(select from family_private.family_notifications n
    join family_private.delivery_clock_recipients a using(recipient_id)
    join family_private.profile_change_requests r on r.id=n.request_id and r.family_id=a.family_id
    join auth.users u on u.id=a.recipient_id and lower(u.email)=lower(a.verified_email) and u.email_confirmed_at is not null
    where n.delivery_status in ('pending','sending') and n.retry_at<=now()) then return; end if;
  stamp:=floor(extract(epoch from clock_timestamp()));
  perform net.http_post(url:=cfg.endpoint,
    body:=jsonb_build_object('stamp',stamp,'signature',encode(extensions.hmac(
      convert_to('family-approval-tick:'||stamp,'UTF8'),cfg.signing_key,'sha256'),'hex')),
    timeout_milliseconds:=25000);
end $$;
revoke all on function family_private.tick_family_delivery() from public,anon,authenticated,service_role;

create function public.claim_family_clock_notification(input_stamp bigint,input_signature text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg family_private.delivery_clock; due uuid; job jsonb; current_second bigint:=floor(extract(epoch from clock_timestamp()));
begin
  select * into strict cfg from family_private.delivery_clock where singleton for update;
  if cfg.endpoint is null or input_stamp is null or input_stamp not between current_second-60 and current_second
    or input_signature is null or input_signature !~ '^[0-9a-f]{64}$'
    or sha256(decode(input_signature,'hex')) <> sha256(extensions.hmac(
      convert_to('family-approval-tick:'||input_stamp,'UTF8'),cfg.signing_key,'sha256'))
    then raise insufficient_privilege; end if;
  if input_stamp <= cfg.consumed_at then return null; end if;
  update family_private.delivery_clock set consumed_at=input_stamp where singleton;
  select n.id into due from family_private.family_notifications n
    join family_private.delivery_clock_recipients a using(recipient_id)
    join family_private.profile_change_requests r on r.id=n.request_id and r.family_id=a.family_id
    join auth.users u on u.id=a.recipient_id and lower(u.email)=lower(a.verified_email) and u.email_confirmed_at is not null
    where n.delivery_status in ('pending','sending') and n.retry_at<=now()
    order by n.retry_at,n.created_at limit 1 for update of n,u,a skip locked;
  if due is null then return null; end if;
  job:=public.claim_family_notification(due);
  if job is null then return null; end if;
  -- Explicitly authorized mail test. Never route this job to a linked LINE account.
  return job || jsonb_build_object('line',null,'channel','email');
end $$;
revoke all on function public.claim_family_clock_notification(bigint,text) from public,anon,authenticated;
grant execute on function public.claim_family_clock_notification(bigint,text) to service_role;
select cron.schedule('family-approval-delivery','* * * * *','select family_private.tick_family_delivery()');
commit;
