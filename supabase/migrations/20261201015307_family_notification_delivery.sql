begin;
alter table family_private.family_notifications add column lease_id uuid;
create function public.claim_family_notification(input_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare n family_private.family_notifications%rowtype; email text; line_id text;
begin
  select * into n from family_private.family_notifications where (input_id is null or id=input_id)
    and delivery_status in ('pending','sending') and retry_at<=now()
    order by retry_at,created_at limit 1 for update skip locked;
  if not found then return null; end if;
  update family_private.family_notifications set lease_id=gen_random_uuid(),delivery_status='sending',
    attempt_count=attempt_count+1,retry_at=now()+interval '3 minutes' where id=n.id returning * into n;
  select u.email into email from auth.users u where u.id=n.recipient_id and u.email_confirmed_at is not null;
  select c.line_user_id into line_id from public.line_notification_connections c join public.notification_preferences p
    on p.user_id=c.user_id where c.user_id=n.recipient_id and c.status='active' and p.line_enabled;
  return jsonb_build_object('id',n.id,'lease',n.lease_id,'event',n.event,'request',n.request_id,
    'email',email,'line',line_id,'attempt',n.attempt_count,'channel',n.delivery_channel);
end;
$$;
create function public.finish_family_notification(input_id uuid,input_lease uuid,input_status text,input_channel text,input_ref text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if input_status not in ('pending','sent','unavailable','failed') then raise exception 'invalid outcome'; end if;
  update family_private.family_notifications set lease_id=null,delivery_status=input_status,
    delivery_channel=input_channel,provider_ref=left(input_ref,150),
    retry_at=now()+make_interval(mins=>least(240,attempt_count*5))
    where id=input_id and lease_id=input_lease and delivery_status='sending';
end;
$$;
revoke all on function public.claim_family_notification(uuid),public.finish_family_notification(uuid,uuid,text,text,text)
 from public,anon,authenticated;
grant execute on function public.claim_family_notification(uuid),public.finish_family_notification(uuid,uuid,text,text,text) to service_role;
commit;
