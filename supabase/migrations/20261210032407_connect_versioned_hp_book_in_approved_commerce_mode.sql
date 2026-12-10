-- Keep the original TEST RPCs for existing TEST offers; release traffic uses the
-- same verified-account and verified-payment conditions with an explicit mode.
alter table family_private.individual_bank_book_activations
  drop constraint individual_book_approval_source,
  add constraint individual_book_approval_source check (
    (source = 'individual_application' and approved_by is not null)
    or (source in ('hp_guest_checkout_test', 'hp_guest_checkout') and approved_by is null and interview_total = 0)
  );

create function public.issue_hp_book_offer(input_mode text, input_offer_hash text, input_fingerprint text,
  input_edition text, input_documents jsonb, input_data_notice jsonb, input_conditions jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  product public.commerce_products%rowtype;
  offer_id uuid;
  product_label text;
  offer_source text := case when input_mode = 'live' then 'hp_guest_checkout' else 'hp_guest_checkout_test' end;
begin
  perform public.require_commerce_mode(input_mode);
  if input_conditions->>'version' is distinct from 'book-2026-12-r1'
    or input_edition is null or input_edition not in ('standard', 'premium')
    or not coalesce(input_offer_hash ~ '^[a-f0-9]{64}$', false)
    or not coalesce(input_fingerprint ~ '^[a-f0-9]{64}$', false)
    or jsonb_typeof(input_documents) is distinct from 'array' or input_data_notice->>'version' is null then
    raise exception '商品を確認できません' using errcode = '22023';
  end if;
  select * into product from public.commerce_products
    where product_code = input_edition || '_bundle_v2' and is_active and currency = 'jpy';
  if product.product_code is null or product.amount_jpy <= 0 then
    raise exception '商品を確認できません' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext(input_fingerprint));
  if (select count(*) from public.individual_web_applications a
    where a.created_at >= now() - interval '1 hour'
      and a.snapshot->>'source' = offer_source
      and a.snapshot->>'fingerprint' = input_fingerprint) >= 6 then
    raise exception '時間をおいてお試しください' using errcode = '54000';
  end if;

  product_label := case input_edition when 'standard' then 'スタンダードBOOK（1冊）'
    else 'プレミアムBOOK（1冊）' end;
  insert into public.individual_web_applications (token_hash, valid_until, snapshot) values (
    input_offer_hash, now() + interval '1 day',
    jsonb_build_object(
      'source', offer_source, 'edition', input_edition, 'fingerprint', input_fingerprint,
      'deliveryCheck', false, 'customerMailFormat', 'branded-v2',
      'documents', input_documents, 'dataNotice', input_data_notice,
      'consents', jsonb_build_array(
        jsonb_build_object('key','agreement','text', input_data_notice->>'agreement'),
        jsonb_build_object('key','productionTerms','text',concat(input_conditions->>'production', input_conditions->>'self'))
      ),
      'paymentTerms', jsonb_build_object(
        'contractFormation','当社から承諾通知が届いた時点',
        'purchaseConditions',input_conditions,
        'productionPeriod','ご本人が制作開始を選んだ日から1年間'
      ),
      'offer', jsonb_build_object(
        'source',offer_source, 'revision',input_conditions->>'version',
        'items',jsonb_build_array(jsonb_build_object('label',product_label,'amount',product.amount_jpy)),
        'total',product.amount_jpy, 'service',jsonb_build_object(
          'summary','スマートフォンで語り、ご自身のBOOKを制作できます。',
          'delivery','制作完了後に刊行手続きを行います。','details','[]'::jsonb
        )
      )
    )
  ) returning id into offer_id;
  return offer_id;
end;
$$;

create function public.connect_hp_book(input_mode text, input_application_id uuid,
  input_actor uuid, input_project_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  application public.individual_web_applications%rowtype;
  approval family_private.individual_bank_book_activations%rowtype;
  project public.book_projects%rowtype;
  purchase public.commerce_orders%rowtype;
  edition text;
  total integer;
  offer_source text := case when input_mode = 'live' then 'hp_guest_checkout' else 'hp_guest_checkout_test' end;
  previous_payment_setting text := current_setting('app.payment_flow', true);
begin
  perform public.require_commerce_mode(input_mode);
  select a.* into application from public.individual_web_applications a
    join auth.users u on u.id = input_actor and u.email_confirmed_at is not null
      and not coalesce(u.is_anonymous, false)
    where a.id = input_application_id and lower(btrim(a.applicant->>'email')) = lower(btrim(u.email))
      and a.accepted_at is not null and a.paid_at is not null and a.payment_method = 'card'
      and a.payment_reference ~ '^pi_[a-zA-Z0-9]+$' and starts_with(a.stripe_session_id, 'cs_' || input_mode || '_')
      and a.snapshot->>'source' = offer_source
      and a.snapshot#>>'{paymentTerms,purchaseConditions,version}' = 'book-2026-12-r1'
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
    application.stripe_session_id, application.payment_reference, input_mode,
    jsonb_build_object('payment_method','card','source',offer_source,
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
    values(application.id,edition,total,offer_source,purchase.id);
  perform set_config('app.payment_flow',coalesce(previous_payment_setting,''),true);
  return jsonb_build_object('project_id',project.id,'order_id',purchase.id);
end;
$$;

revoke all on function public.issue_hp_book_offer(text,text,text,text,jsonb,jsonb,jsonb),
  public.connect_hp_book(text,uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.issue_hp_book_offer(text,text,text,text,jsonb,jsonb,jsonb),
  public.connect_hp_book(text,uuid,uuid,uuid) to service_role;
