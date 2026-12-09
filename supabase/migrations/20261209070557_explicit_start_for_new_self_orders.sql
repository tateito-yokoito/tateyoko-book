-- Production commencement is versioned separately from the published refund terms.
-- Only the authenticated, explicitly enabled checkout flow opts in. An existing
-- contract is returned without changing its version, included terms or deadline.
alter table public.experience_contracts add column production_start_policy text
  not null default 'payment' check (production_start_policy in ('payment', 'explicit'));

create function public.register_explicit_self_experience(input_order_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  purchase public.commerce_orders%rowtype;
  contract public.experience_contracts%rowtype;
begin
  select * into purchase from public.commerce_orders where id = input_order_id for update;
  if purchase.id is null or purchase.order_type is distinct from 'self'
    or purchase.pricing_version is distinct from 'v2'
    or purchase.production_method_v2 is distinct from 'self_or_family'
    or purchase.stripe_checkout_session_id is not null then
    return public.register_experience_contract(input_order_id);
  end if;
  select * into contract from public.experience_contracts where order_id = purchase.id;
  if contract.order_id is not null then return to_jsonb(contract); end if;
  perform public.register_experience_contract(purchase.id);
  update public.experience_contracts set production_start_policy = 'explicit'
    where order_id = purchase.id and purchase_kind = 'self' returning * into contract;
  if contract.order_id is null then return public.register_experience_contract(purchase.id); end if;
  return to_jsonb(contract);
end;
$$;

revoke all on function public.register_explicit_self_experience(uuid) from public, anon, authenticated;
grant execute on function public.register_explicit_self_experience(uuid) to service_role;

CREATE OR REPLACE FUNCTION public.confirm_experience_payment(input_order_id uuid, input_confirmed_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare o public.commerce_orders%rowtype; c public.experience_contracts%rowtype;
begin
  select * into o from public.commerce_orders where id = input_order_id for update;
  select * into c from public.experience_contracts where order_id = input_order_id for update;
  if c.order_id is null then return jsonb_build_object('version', 'legacy'); end if;
  if o.status not in ('paid', 'zero_paid') then raise exception 'Payment is not confirmed'; end if;
  if input_confirmed_at is null or input_confirmed_at < o.created_at - interval '5 minutes'
    or input_confirmed_at > now() + interval '5 minutes' then
    raise exception 'Invalid payment confirmation time';
  end if;
  if c.payment_confirmed_at is null then
    update public.experience_contracts set
      payment_confirmed_at = input_confirmed_at,
      guarantee_expires_at = case when guarantee_days is not null
        then input_confirmed_at + make_interval(days => guarantee_days) end,
      gift_activation_expires_at = case when purchase_kind = 'gift'
        then input_confirmed_at + interval '6 months' end,
      production_started_at = case when purchase_kind = 'self'
        and production_start_policy = 'payment'
        and not (o.pricing_version = 'v2' and o.production_method_v2 = 'interview_staff')
        then input_confirmed_at end,
      production_expires_at = case when purchase_kind = 'self'
        and production_start_policy = 'payment'
        and not (o.pricing_version = 'v2' and o.production_method_v2 = 'interview_staff')
        then input_confirmed_at + interval '1 year' end
    where order_id = input_order_id returning * into c;
  end if;
  return to_jsonb(c);
end;
$function$;


CREATE OR REPLACE FUNCTION public.start_paid_starting_chapter(input_project_id uuid, input_subject_intent_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare c public.experience_contracts%rowtype;
begin
  if not public.can_confirm_experience_intent(input_project_id) then
    raise exception 'Project access is required' using errcode = '42501';
  end if;
  if input_subject_intent_confirmed is distinct from true then
    raise exception 'The subject must choose to begin';
  end if;
  select * into c from public.experience_contracts
    where book_project_id = input_project_id and payment_confirmed_at is not null
      and refund_confirmed_at is null for update;
  if c.order_id is null then raise exception 'An active v2 purchase is required'; end if;
  if exists (select 1 from public.commerce_orders o where o.id = c.order_id
    and o.pricing_version = 'v2' and o.production_method_v2 = 'interview_staff') then
    raise exception 'Staff interview production must be started by the consent workflow'
      using errcode = '42501';
  end if;
  if exists (select 1 from public.experience_refund_requests where order_id = c.order_id) then
    raise exception 'A refund request is being processed';
  end if;
  if c.production_started_at is null then
    if c.production_start_policy = 'payment'
      and (c.gift_activation_expires_at is null or now() > c.gift_activation_expires_at) then
      raise exception 'Please contact support to extend the gift activation period';
    end if;
    update public.experience_contracts set production_started_at = now(),
      production_expires_at = case when c.production_start_policy = 'explicit'
        then (((now() at time zone 'Asia/Tokyo')::date + interval '1 year'
          + case when to_char(now() at time zone 'Asia/Tokyo', 'MM-DD') = '02-29' then interval '1 day' else interval '0 days' end)
          at time zone 'Asia/Tokyo') - interval '1 microsecond'
        else now() + interval '1 year' end
      where order_id = c.order_id returning * into c;
  end if;
  if now() > c.production_expires_at then
    raise exception 'Please contact support to extend the production period';
  end if;
  return jsonb_build_object('production_started_at', c.production_started_at,
    'production_expires_at', c.production_expires_at);
end;
$function$;
