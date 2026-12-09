-- An order adopts these conditions only when its checkout records acceptance.
-- No existing contract is rewritten. The public checkout remains gated separately.
alter table public.experience_contracts
  add column accepted_purchase_conditions jsonb;

create function public.register_versioned_book_purchase(
  input_order_id uuid, input_conditions jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  purchase public.commerce_orders%rowtype;
  contract public.experience_contracts%rowtype;
begin
  select * into purchase from public.commerce_orders where id = input_order_id for update;
  select * into contract from public.experience_contracts where order_id = input_order_id;
  if contract.order_id is not null then return to_jsonb(contract); end if;
  if purchase.id is null or purchase.pricing_version is distinct from 'v2'
    or purchase.stripe_checkout_session_id is not null
    or input_conditions->>'version' is distinct from 'book-2026-12-r1' then
    raise exception 'New purchase conditions require a new checkout';
  end if;

  perform public.register_experience_contract(purchase.id);
  update public.experience_contracts set
    production_start_policy = 'explicit',
    guarantee_days = null,
    accepted_purchase_conditions = input_conditions || jsonb_build_object(
      'accepted_at', now(),
      'voluntary_gift_guarantee', purchase.order_type = 'gift',
      'purchaser_user_id', purchase.purchaser_user_id,
      'payment_method', 'card',
      'quote', purchase.quote_snapshot_v2
    )
  where order_id = purchase.id returning * into contract;
  return to_jsonb(contract);
end;
$$;

revoke all on function public.register_versioned_book_purchase(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.register_versioned_book_purchase(uuid,jsonb) to service_role;

create function family_private.book_gift_base_guarantee_deadline(
  payment_at timestamptz, delivery_at timestamptz
) returns timestamptz
language sql immutable strict set search_path = '' as $$
  with dates as (
    select (payment_at at time zone 'Asia/Tokyo')::date as paid_on,
      (delivery_at at time zone 'Asia/Tokyo')::date as delivered_on
  ), cutoff as (
    select (paid_on + interval '3 months')::date as undelivered_through,
      paid_on, delivered_on from dates
  )
  select ((case
    when delivered_on between paid_on and undelivered_through then delivered_on + 46
    else undelivered_through + 1 end)::timestamp at time zone 'Asia/Tokyo') - interval '1 microsecond'
  from cutoff;
$$;
revoke all on function family_private.book_gift_base_guarantee_deadline(timestamptz,timestamptz) from public, anon, authenticated;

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
        then input_confirmed_at + make_interval(days => guarantee_days)
        when accepted_purchase_conditions->>'voluntary_gift_guarantee' = 'true'
        then family_private.book_gift_base_guarantee_deadline(input_confirmed_at, 'infinity'::timestamptz) end,
      gift_activation_expires_at = case when purchase_kind = 'gift' and accepted_purchase_conditions is null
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
    if c.accepted_purchase_conditions is not null and exists (
      select 1 from public.commerce_orders o join public.book_projects p on p.id = input_project_id
      where o.id = c.order_id and o.metadata->>'gift_mode' = 'family_managed'
        and p.onboarding_preferences->>'subject_consent_confirmed_at' is null
    ) then
      raise exception 'ご本人の了承を確認してください' using errcode = '42501';
    end if;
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

create or replace function public.request_experience_refund(input_order_id uuid)
returns jsonb
language plpgsql security definer set search_path = public, auth
as $$
declare
  c public.experience_contracts%rowtype;
  r public.experience_refund_requests%rowtype;
  g public.gift_orders%rowtype;
  o public.commerce_orders%rowtype;
  package_refund integer := 0;
  full_order_guarantee boolean;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select * into c from public.experience_contracts
    where order_id = input_order_id for update;
  if c.order_id is null or c.purchaser_user_id <> auth.uid() then
    raise exception 'Only the purchaser may request a refund' using errcode = '42501';
  end if;
  if c.accepted_purchase_conditions is not null then
    raise exception 'この購入のキャンセル・返金は運営にご相談ください' using errcode = '22023';
  end if;
  select * into r from public.experience_refund_requests
    where order_id = input_order_id;
  if r.id is not null then return to_jsonb(r); end if;
  if c.subject_person_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(c.subject_person_id::text, 0));
  end if;
  select * into o from public.commerce_orders where id = input_order_id;
  full_order_guarantee := c.policy_version = '2.0'
    and c.purchase_kind = 'gift' and c.guarantee_days = 45;
  if c.payment_confirmed_at is null or c.refund_confirmed_at is not null
    or (case when full_order_guarantee then coalesce(o.amount_total, 0) = 0
             else c.base_paid_amount = 0 end)
    or c.main_experience_started_at is not null
    or now() > c.guarantee_expires_at then
    raise exception 'This order is not eligible for the voluntary guarantee';
  end if;
  if exists (select 1 from public.experience_refund_requests
      where subject_person_id = c.subject_person_id) then
    raise exception 'This subject already has a guarantee request';
  end if;
  if full_order_guarantee then
    -- Do not attempt a second automatic refund after a separate partial refund.
    -- Operations must reconcile that payment before the remaining balance is returned.
    if coalesce(o.refund_amount, 0) > 0 then
      raise exception 'An existing partial refund requires review';
    end if;
    insert into public.experience_refund_requests(
      order_id, subject_person_id, requested_by,
      base_amount, requested_amount, identity_review_required
    ) values (
      c.order_id, c.subject_person_id, auth.uid(),
      c.base_paid_amount, o.amount_total, c.subject_person_id is null
    ) returning * into r;
  else
    select * into g from public.gift_orders where commerce_order_id = input_order_id;
    if o.gift_package_amount > 0 then
      if g.id is null then raise exception 'Physical option fulfilment needs review'; end if;
      if g.package_status not in ('shipped', 'delivered') then
        package_refund := least(o.gift_package_amount,
          greatest(0, o.amount_total - c.base_paid_amount));
      end if;
    end if;
    insert into public.experience_refund_requests(
      order_id, subject_person_id, requested_by,
      base_amount, requested_amount, identity_review_required
    ) values (
      c.order_id, c.subject_person_id, auth.uid(),
      c.base_paid_amount, c.base_paid_amount + package_refund,
      c.subject_person_id is null
    ) returning * into r;
  end if;
  return to_jsonb(r);
end;
$$;

create or replace function public.list_my_experience_contracts()
returns jsonb
language sql stable security definer set search_path = public, auth
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'order_id', c.order_id, 'book_project_id', c.book_project_id,
    'purchase_kind', c.purchase_kind, 'base_paid_amount', c.base_paid_amount,
    'guarantee_days', c.guarantee_days,
    'full_order_guarantee', c.policy_version = '2.0'
      and c.purchase_kind = 'gift' and c.guarantee_days = 45,
    'purchase_conditions_version', c.accepted_purchase_conditions->>'version',
    'voluntary_gift_guarantee', c.accepted_purchase_conditions->'voluntary_gift_guarantee',
    'interview_support', o.production_method_v2 = 'interview_staff',
    'book_confirmed', exists (select 1 from public.book_work_manifests w
      where w.book_project_id = c.book_project_id and w.confirmed_at is not null),
    'production_expires_at', c.production_expires_at,
    'order_number', o.order_number,
    'guarantee_expires_at', case
      when c.accepted_purchase_conditions->>'voluntary_gift_guarantee' = 'true' then
        family_private.book_gift_base_guarantee_deadline(c.payment_confirmed_at,
          coalesce(
            (select g.claimed_at from public.gift_orders g where g.commerce_order_id = c.order_id
              and g.claimed_by_user_id <> c.purchaser_user_id),
            case when p.onboarding_preferences->>'subject_consent_confirmed_at' is not null
              and o.metadata->>'gift_mode' = 'family_managed' then c.production_started_at end,
            'infinity'::timestamptz))
      else c.guarantee_expires_at end,
    'main_started_at', c.main_experience_started_at,
    'refund_status', r.status,
    'export_available_until', c.export_available_until,
    'guarantee_previously_used', exists(
      select 1 from public.experience_refund_requests prior
      where prior.subject_person_id = c.subject_person_id
        and prior.order_id <> c.order_id),
    'is_purchaser', c.purchaser_user_id = auth.uid(),
    'is_owner', p.owner_user_id = auth.uid(),
    'can_request_refund', c.accepted_purchase_conditions is null and c.purchaser_user_id = auth.uid()
      and (case when c.policy_version = '2.0'
                      and c.purchase_kind = 'gift'
                      and c.guarantee_days = 45
                then o.amount_total > 0 and coalesce(o.refund_amount, 0) = 0
                else c.base_paid_amount > 0 end)
      and c.main_experience_started_at is null
      and c.refund_confirmed_at is null
      and (now() <= c.guarantee_expires_at or r.id is not null)
      and not exists(
        select 1 from public.experience_refund_requests prior
        where prior.subject_person_id = c.subject_person_id
          and prior.order_id <> c.order_id)
  ) order by c.created_at desc), '[]'::jsonb)
  from public.experience_contracts c
  join public.commerce_orders o on o.id = c.order_id
  left join public.book_projects p on p.id = c.book_project_id
  left join public.experience_refund_requests r on r.order_id = c.order_id
  where auth.uid() is not null and c.payment_confirmed_at is not null
    and (c.purchaser_user_id = auth.uid() or p.owner_user_id = auth.uid());
$$;

-- Copy only acceptance recorded with a newly issued offer. Linking an old
-- quote after rollout must continue to use that quote's original terms.
create function family_private.individual_purchase_conditions(
  input_application public.individual_web_applications
) returns jsonb language sql stable set search_path = '' as $$
  select case
    when input_application.accepted_at is not null
      and input_application.snapshot#>>'{paymentTerms,purchaseConditions,version}' = 'book-2026-12-r1'
    then (input_application.snapshot#>'{paymentTerms,purchaseConditions}') || jsonb_build_object(
      'accepted_at', input_application.accepted_at,
      'payment_method', input_application.payment_method,
      'voluntary_gift_guarantee', false,
      'quote', input_application.snapshot->'offer',
      'documents', input_application.snapshot->'documents',
      'consents', input_application.snapshot->'consents',
      'application_id', input_application.id
    )
    end;
$$;
revoke all on function family_private.individual_purchase_conditions(public.individual_web_applications) from public, anon, authenticated;

create function public.issue_versioned_test_hp_book_offer(input_offer_hash text, input_fingerprint text,
  input_edition text, input_documents jsonb, input_data_notice jsonb, input_conditions jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare offer_id uuid;
begin
  if input_conditions->>'version' is distinct from 'book-2026-12-r1' then
    raise exception '購入条件を確認できません' using errcode = '22023';
  end if;
  offer_id := public.issue_test_hp_book_offer(input_offer_hash, input_fingerprint, input_edition,
    input_documents, input_data_notice);
  update public.individual_web_applications
  set snapshot = jsonb_set(snapshot, '{paymentTerms,purchaseConditions}', input_conditions)
  where id = offer_id;
  return offer_id;
end;
$$;
revoke all on function public.issue_versioned_test_hp_book_offer(text,text,text,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.issue_versioned_test_hp_book_offer(text,text,text,jsonb,jsonb,jsonb) to service_role;

create or replace function public.claim_individual_bank_book(input_receipt_token text, input_project_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  verified_email text;
  applicant public.individual_web_applications%rowtype;
  approval family_private.individual_bank_book_activations%rowtype;
  project public.book_projects%rowtype;
  purchase public.commerce_orders%rowtype;
  product text;
  prior_payment_setting text := current_setting('app.payment_flow', true);
begin
  if actor is null or input_receipt_token is null
    or input_receipt_token !~ '^[a-f0-9]{64}$' then
    raise exception '申込み控えと本人確認をご確認ください' using errcode = '42501';
  end if;
  select lower(btrim(u.email)) into verified_email from auth.users u
    where u.id = actor and u.email_confirmed_at is not null and not coalesce(u.is_anonymous, false);
  select a.* into applicant from public.individual_web_applications a
    where a.receipt_hash = encode(extensions.digest(input_receipt_token, 'sha256'), 'hex')
      and lower(btrim(a.applicant->>'email')) = verified_email
      and a.accepted_at is not null and a.paid_at is not null
      and a.payment_method = 'bank' and a.payment_reference like 'bank:%'
    for update;
  if applicant.id is null then
    raise exception '申込み控えと本人確認をご確認ください' using errcode = '42501';
  end if;
  select * into approval from family_private.individual_bank_book_activations
    where application_id = applicant.id for update;
  if approval.application_id is null
    or applicant.snapshot#>>'{offer,total}' is distinct from approval.approved_total::text then
    raise exception '制作の準備ができ次第ご案内します' using errcode = '22023';
  end if;
  select * into project from public.book_projects where id = input_project_id for update;
  if project.owner_user_id is distinct from actor or project.status is distinct from 'active'
    or project.project_type is distinct from 'koebook'
    or not exists (
      select 1 from public.user_person_links l join public.persons person on person.id = l.person_id
      where l.user_id = actor and l.role = 'self' and person.id = project.subject_person_id
        and person.family_id = project.family_id
    ) then
    raise exception 'ご本人の制作するBOOKを選んでください' using errcode = '42501';
  end if;
  if approval.order_id is not null then
    select * into purchase from public.commerce_orders where id = approval.order_id;
    if purchase.book_project_id is distinct from project.id
      or purchase.purchaser_user_id is distinct from actor
      or purchase.status is distinct from 'paid'
      or project.commerce_order_id is distinct from purchase.id
      or project.access_status is distinct from 'paid' then
      raise exception 'この申込みの購入権を確認できません' using errcode = '42501';
    end if;
    return jsonb_build_object('project_id', project.id, 'order_id', purchase.id);
  end if;
  if project.access_status in ('paid', 'gifted', 'legacy', 'refunded')
    or project.commerce_order_id is not null or project.purchased_at is not null
    or exists (
      select 1 from public.commerce_orders o where o.book_project_id = project.id
        and o.status in ('checkout_pending', 'paid', 'zero_paid', 'refund_pending')
    ) then
    raise exception 'このBOOKには進行中または完了済みの購入があります' using errcode = '23505';
  end if;
  product := approval.edition || '_bundle_v2';
  perform set_config('app.payment_flow', 'on', true);
  insert into public.commerce_orders (
    purchaser_user_id, book_project_id, order_type, product_code, amount_subtotal, amount_total,
    status, purchased_at, includes_base_book, base_book_amount, edition_v2, production_method_v2, metadata
  ) values (
    actor, project.id, 'self', product, approval.approved_total, approval.approved_total,
    'paid', applicant.paid_at, true, approval.approved_total, approval.edition, 'self_or_family',
    jsonb_build_object('payment_method', 'bank', 'source', 'individual_application')
  ) returning * into purchase;
  insert into public.experience_contracts (
    order_id, policy_version, book_project_id, subject_person_id, purchaser_user_id,
    purchase_kind, base_paid_amount, payment_confirmed_at, accepted_purchase_conditions, production_start_policy
  ) values (
    purchase.id, '2.1', project.id, project.subject_person_id, actor,
    'self', approval.approved_total, applicant.paid_at,
    family_private.individual_purchase_conditions(applicant),
    case when family_private.individual_purchase_conditions(applicant) is not null then 'explicit' else 'payment' end
  );
  update public.book_projects set
    purchaser_user_id = actor, commerce_order_id = purchase.id, purchased_at = applicant.paid_at,
    product_code = product, access_status = 'paid', purchased_edition_v2 = approval.edition,
    production_method_v2 = 'self_or_family'
  where id = project.id;
  update family_private.individual_bank_book_activations set order_id = purchase.id
    where application_id = applicant.id;
  perform set_config('app.payment_flow', coalesce(prior_payment_setting, ''), true);
  return jsonb_build_object('project_id', project.id, 'order_id', purchase.id);
end;
$$;

create or replace function public.connect_test_hp_book(input_application_id uuid,
  input_actor uuid, input_project_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  application public.individual_web_applications%rowtype;
  approval family_private.individual_bank_book_activations%rowtype;
  project public.book_projects%rowtype;
  purchase public.commerce_orders%rowtype;
  edition text;
  total integer;
  previous_payment_setting text := current_setting('app.payment_flow', true);
begin
  perform public.require_commerce_mode('test');
  select a.* into application from public.individual_web_applications a
    join auth.users u on u.id = input_actor and u.email_confirmed_at is not null
      and not coalesce(u.is_anonymous, false)
    where a.id = input_application_id and lower(btrim(a.applicant->>'email')) = lower(btrim(u.email))
      and a.accepted_at is not null and a.paid_at is not null and a.payment_method = 'card'
      and a.payment_reference ~ '^pi_[a-zA-Z0-9]+$' and a.stripe_session_id like 'cs_test_%'
      and a.snapshot->>'source' = 'hp_guest_checkout_test'
    for update of a;
  if application.id is null then
    raise exception '申込み控えと本人確認をご確認ください' using errcode = '42501';
  end if;
  edition := application.snapshot->>'edition';
  total := (application.snapshot#>>'{offer,total}')::integer;
  select * into project from public.book_projects where id = input_project_id for update;
  if project.owner_user_id is distinct from input_actor or project.status is distinct from 'active'
    or project.project_type is distinct from 'koebook'
    or not exists (select 1 from public.user_person_links l join public.persons p
      on p.id=l.person_id and p.family_id=project.family_id
      where l.role='self' and l.user_id=input_actor and l.person_id=project.subject_person_id) then
    raise exception 'ご本人の制作するBOOKを選んでください' using errcode = '42501';
  end if;
  select * into approval from family_private.individual_bank_book_activations
    where application_id = application.id for update;
  if approval.order_id is not null then
    select * into purchase from public.commerce_orders where id=approval.order_id;
    if purchase.book_project_id is distinct from project.id or purchase.purchaser_user_id is distinct from input_actor
      or purchase.status is distinct from 'paid' or project.commerce_order_id is distinct from purchase.id
      or project.access_status is distinct from 'paid' then
      raise exception 'この申込みの購入権を確認できません' using errcode = '42501';
    end if;
    return jsonb_build_object('project_id', project.id, 'order_id', purchase.id);
  end if;
  if project.access_status is distinct from 'trial' or project.commerce_order_id is not null
    or project.purchased_at is not null or exists (select 1 from public.commerce_orders o
      where o.book_project_id=project.id and o.status in ('checkout_pending','paid','zero_paid','refund_pending')) then
    raise exception 'このBOOKには進行中または完了済みの購入があります' using errcode = '23505';
  end if;

  perform set_config('app.payment_flow', 'on', true);
  insert into public.commerce_orders (
    purchaser_user_id, book_project_id, order_type, product_code, amount_subtotal, amount_total,
    status, purchased_at, includes_base_book, base_book_amount, edition_v2, production_method_v2,
    stripe_checkout_session_id, stripe_payment_intent_id, stripe_mode, metadata
  ) values (
    input_actor, project.id, 'self', edition || '_bundle_v2', total, total,
    'paid', application.paid_at, true, total, edition, 'self_or_family',
    application.stripe_session_id, application.payment_reference, 'test',
    jsonb_build_object('payment_method','card','source','hp_guest_checkout_test',
      'payment_terms', application.snapshot->'paymentTerms','documents',application.snapshot->'documents',
      'consents',application.snapshot->'consents','accepted_at',application.accepted_at)
  ) returning * into purchase;
  insert into public.experience_contracts (
    order_id, policy_version, book_project_id, subject_person_id, purchaser_user_id,
    purchase_kind, base_paid_amount, payment_confirmed_at, accepted_purchase_conditions, production_start_policy
  ) values (
    purchase.id, '2.1', project.id, project.subject_person_id, input_actor,
    'self', total, application.paid_at,
    family_private.individual_purchase_conditions(application),
    case when family_private.individual_purchase_conditions(application) is not null then 'explicit' else 'payment' end
  );
  update public.book_projects set purchaser_user_id=input_actor, commerce_order_id=purchase.id,
    purchased_at=application.paid_at, product_code=edition || '_bundle_v2', access_status='paid',
    purchased_edition_v2=edition, production_method_v2='self_or_family'
  where id=project.id;
  insert into family_private.individual_bank_book_activations
    (application_id,edition,approved_total,source,order_id)
    values(application.id,edition,total,'hp_guest_checkout_test',purchase.id);
  perform set_config('app.payment_flow',coalesce(previous_payment_setting,''),true);
  return jsonb_build_object('project_id',project.id,'order_id',purchase.id);
end;
$$;

create or replace function public.connect_individual_interview_book(input_application_id uuid,
  input_actor uuid, input_project_id uuid, input_availability text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  application public.individual_web_applications%rowtype;
  approval family_private.individual_bank_book_activations%rowtype;
  project public.book_projects%rowtype;
  purchase public.commerce_orders%rowtype;
  consultation_id uuid;
  previous_payment_setting text := current_setting('app.payment_flow', true);
begin
  if input_availability is null or length(input_availability) > 500 then
    raise exception '日程の希望は500文字以内で入力してください' using errcode = '22023';
  end if;
  select a.* into application from public.individual_web_applications a
    join auth.users u on u.id = input_actor and u.email_confirmed_at is not null
      and not coalesce(u.is_anonymous, false)
    where a.id = input_application_id and lower(btrim(a.applicant->>'email')) = lower(btrim(u.email))
      and a.accepted_at is not null and a.paid_at is not null and a.payment_method = 'bank'
      and a.payment_reference like 'bank:%'
    for update of a;
  if application.id is null then
    raise exception '申込み控えと本人確認をご確認ください' using errcode = '42501';
  end if;
  select * into approval from family_private.individual_bank_book_activations
    where application_id = application.id and edition = 'premium' and interview_total = 30000
      and approved_total::text = application.snapshot#>>'{offer,total}' for update;
  if approval.application_id is null then
    raise exception '制作の準備ができ次第ご案内します' using errcode = '22023';
  end if;
  select * into project from public.book_projects where id = input_project_id for update;
  if project.owner_user_id is distinct from input_actor or project.status is distinct from 'active'
    or project.project_type is distinct from 'koebook'
    or not exists (select 1 from public.user_person_links l
      join public.persons p on p.id = l.person_id and p.family_id = project.family_id
      where l.user_id = input_actor and l.role = 'self' and l.person_id = project.subject_person_id) then
    raise exception 'ご本人の制作するBOOKを選んでください' using errcode = '42501';
  end if;
  if approval.order_id is not null then
    select * into purchase from public.commerce_orders where id = approval.order_id;
    if purchase.book_project_id is distinct from project.id
      or purchase.purchaser_user_id is distinct from input_actor
      or purchase.status is distinct from 'paid'
      or project.commerce_order_id is distinct from purchase.id
      or project.access_status is distinct from 'paid' then
      raise exception 'この申込みの購入権を確認できません' using errcode = '42501';
    end if;
    return jsonb_build_object('project_id', project.id, 'order_id', purchase.id,
      'consultation_id', purchase.consultation_id_v2);
  end if;
  if project.access_status is distinct from 'trial' or project.commerce_order_id is not null
    or project.purchased_at is not null or exists (
      select 1 from public.commerce_orders o where o.book_project_id = project.id
        and o.status in ('checkout_pending', 'paid', 'zero_paid', 'refund_pending')
    ) then
    raise exception 'このBOOKには進行中または完了済みの購入があります' using errcode = '23505';
  end if;
  perform set_config('app.payment_flow', 'on', true);
  insert into public.commerce_orders (
    purchaser_user_id, book_project_id, order_type, product_code, amount_subtotal, amount_total,
    status, purchased_at, includes_base_book, base_book_amount, edition_v2,
    production_method_v2, pricing_version, standard_extra_copy_count, premium_copy_count,
    requested_standard_extra_copy_count, requested_premium_copy_count, metadata
  ) values (
    input_actor, project.id, 'self', 'premium_bundle_v2', approval.approved_total, approval.approved_total,
    'paid', application.paid_at, true, 65000, 'premium', 'interview_staff', 'v2',
    approval.standard_extra_count, approval.premium_extra_count,
    approval.standard_extra_count, approval.premium_extra_count,
    jsonb_build_object('payment_method', 'bank', 'source', 'individual_application',
      'application_id', application.id, 'offer', application.snapshot->'offer',
      'documents', application.snapshot->'documents', 'consents', application.snapshot->'consents',
      'accepted_at', application.accepted_at)
  ) returning * into purchase;
  insert into public.commerce_v2_order_items (order_id, product_code, quantity, unit_amount_jpy)
    values (purchase.id, 'premium_bundle_v2', 1, 65000), (purchase.id, 'interview_support_v1', 1, 30000);
  insert into public.commerce_v2_order_items (order_id, product_code, quantity, unit_amount_jpy)
    select purchase.id, item.code, item.quantity, item.unit_price
    from (values ('standard_extra_v2', approval.standard_extra_count, 5000),
                 ('premium_extra_v2', approval.premium_extra_count, 35000)) as item(code, quantity, unit_price)
    where item.quantity > 0;
  insert into public.commerce_v2_consultations (
    requester_user_id, order_type, product_preference, agreed_edition, standard_extra_count, premium_extra_count,
    contact_name, contact_email, contact_phone, consent_to_contact, consultation_text,
    status, agreed_at, order_id, request_key
  ) values (
    input_actor, 'self', 'premium', 'premium', approval.standard_extra_count, approval.premium_extra_count,
    application.applicant->>'name',
    application.applicant->>'email', application.applicant->>'phone', true, input_availability,
    'paid', application.accepted_at, purchase.id, application.id
  ) returning id into consultation_id;
  update public.commerce_orders set consultation_id_v2 = consultation_id where id = purchase.id;
  insert into public.experience_contracts (
    order_id, policy_version, book_project_id, subject_person_id, purchaser_user_id,
    purchase_kind, base_paid_amount, payment_confirmed_at, accepted_purchase_conditions, production_start_policy
  ) values (
    purchase.id, '2.1', project.id, project.subject_person_id, input_actor,
    'self', 65000, application.paid_at,
    family_private.individual_purchase_conditions(application),
    case when family_private.individual_purchase_conditions(application) is not null then 'explicit' else 'payment' end
  );
  update public.book_projects set
    purchaser_user_id = input_actor, commerce_order_id = purchase.id, purchased_at = application.paid_at,
    product_code = 'premium_bundle_v2', access_status = 'paid', purchased_edition_v2 = 'premium',
    production_method_v2 = 'interview_staff',
    ordered_standard_extra_copy_count = greatest(ordered_standard_extra_copy_count, approval.standard_extra_count),
    ordered_premium_copy_count = greatest(ordered_premium_copy_count, approval.premium_extra_count)
  where id = project.id;
  update family_private.individual_bank_book_activations set order_id = purchase.id where application_id = application.id;
  perform set_config('app.payment_flow', coalesce(previous_payment_setting, ''), true);
  return jsonb_build_object('project_id', project.id, 'order_id', purchase.id, 'consultation_id', consultation_id);
end;
$$;
