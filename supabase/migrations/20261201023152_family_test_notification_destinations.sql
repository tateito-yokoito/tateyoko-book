begin;
-- An operator authorizes one delivery ID and one channel in the isolated
-- environment. No user-facing API can enroll a destination or choose an address.
create table family_private.test_delivery_consents (
 notification_id uuid primary key references family_private.family_notifications(id),
 channel text not null check(channel in ('line','email')),
 recipient_id uuid not null references auth.users(id),
 expires_at timestamptz not null
);
alter table family_private.test_delivery_consents enable row level security;
revoke all on family_private.test_delivery_consents from public,anon,authenticated,service_role;
create function public.claim_confirmed_test_family_notification(input_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c family_private.test_delivery_consents%rowtype; line_id text; job jsonb;
begin
 select allowlist.* into c from family_private.test_delivery_consents allowlist
 join family_private.family_notifications n on n.id=allowlist.notification_id and n.recipient_id=allowlist.recipient_id
 where n.id=input_id and allowlist.expires_at>now();
 if not found then return null; end if;
 if c.channel='line' then
   select conn.line_user_id into strict line_id from public.line_notification_connections conn
   join auth.identities i on i.user_id=conn.user_id and i.provider='custom:line' and i.provider_id=conn.line_user_id
   where conn.user_id=c.recipient_id and conn.status='active' and md5(i.provider_id)='02985a41bf96806af2e3dad6929125c7';
 end if;
 job:=public.claim_family_notification(input_id);
 if job is null then return null; end if;
 return job || jsonb_build_object('channel',c.channel,'line',line_id,'email',case when c.channel='email' then job->>'email' end);
end;
$$;
revoke all on function public.claim_confirmed_test_family_notification(uuid) from public,anon,authenticated;
grant execute on function public.claim_confirmed_test_family_notification(uuid) to service_role;
commit;
