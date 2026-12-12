-- Preserve the purchase conditions stored on each existing order and offer.
-- Both editions can be fulfilled during rollout. Refund reviews use the accepted edition.
create or replace function public.register_versioned_book_purchase(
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
    or coalesce(input_conditions->>'version','') not in ('book-2026-12-r1','book-2026-12-r2') then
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

create or replace function family_private.individual_purchase_conditions(
  input_application public.individual_web_applications
) returns jsonb language sql stable set search_path = '' as $$
  select case
    when input_application.accepted_at is not null
      and input_application.snapshot#>>'{paymentTerms,purchaseConditions,version}' in ('book-2026-12-r1','book-2026-12-r2')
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

create or replace function public.issue_hp_book_offer(input_mode text, input_offer_hash text, input_fingerprint text,
  input_edition text, input_documents jsonb, input_data_notice jsonb, input_conditions jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  product public.commerce_products%rowtype;
  offer_id uuid;
  product_label text;
  offer_source text := case when input_mode = 'live' then 'hp_guest_checkout' else 'hp_guest_checkout_test' end;
begin
  perform public.require_commerce_mode(input_mode);
  if coalesce(input_conditions->>'version','') not in ('book-2026-12-r1','book-2026-12-r2')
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

create or replace function public.connect_hp_book(input_mode text, input_application_id uuid,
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
      and a.snapshot#>>'{paymentTerms,purchaseConditions,version}' in ('book-2026-12-r1','book-2026-12-r2')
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
    -- An earlier handoff could leave a verified v2 order without its pricing marker.
    if purchase.pricing_version is null and purchase.includes_base_book
      and purchase.metadata->>'source' = offer_source
      and purchase.product_code = edition || '_bundle_v2'
      and purchase.stripe_mode = input_mode
      and purchase.stripe_payment_intent_id = application.payment_reference
      and purchase.stripe_checkout_session_id = application.stripe_session_id then
      perform set_config('app.payment_flow', 'on', true);
      update public.commerce_orders set pricing_version = 'v2' where id = purchase.id;
      perform set_config('app.payment_flow',coalesce(previous_payment_setting,''),true);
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
    status, purchased_at, includes_base_book, base_book_amount, edition_v2, production_method_v2, pricing_version,
    stripe_checkout_session_id, stripe_payment_intent_id, stripe_mode, metadata
  ) values (
    input_actor, project.id, 'self', edition || '_bundle_v2', total, total,
    'paid', application.paid_at, true, total, edition, 'self_or_family', 'v2',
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

create or replace function public.create_book_interview_addon_order(
  input_project uuid, input_actor uuid, input_quote jsonb, input_conditions jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  quote jsonb;
  addon public.commerce_orders%rowtype;
  contact text;
begin
  perform 1 from public.book_projects where id = input_project for update;
  quote := public.get_book_interview_addon_quote(input_project, input_actor);
  if quote->>'status' is distinct from 'available' or input_quote is distinct from quote
    or coalesce(input_conditions->>'version','') not in ('book-2026-12-r1','book-2026-12-r2') then
    raise exception '購入条件または料金を確認してください' using errcode = '22023';
  end if;
  select * into addon from public.commerce_orders o where o.book_project_id = input_project
    and o.purchaser_user_id = input_actor and o.status = 'checkout_pending'
    and o.metadata->>'order_kind' = 'interview_support_addon' for update;
  if addon.id is not null then
    if addon.quote_snapshot_v2 is distinct from quote then
      raise exception '先の決済を確認してください' using errcode = '22023';
    end if;
    return to_jsonb(addon);
  end if;
  select email into contact from auth.users where id = input_actor and email_confirmed_at is not null;
  if nullif(trim(contact),'') is null then raise exception '連絡先のメールアドレスをご確認ください' using errcode = '42501'; end if;
  insert into public.commerce_orders (purchaser_user_id, book_project_id, order_type, product_code,
    amount_subtotal, amount_total, currency, status, includes_base_book, base_book_amount,
    edition_v2, production_method_v2, pricing_version, quote_snapshot_v2, metadata)
  values (input_actor,input_project,'self','interview_support_v1',
    (quote->>'amount_total')::integer,(quote->>'amount_total')::integer,'jpy','checkout_pending',false,0,
    quote->>'edition','interview_staff','v2',quote,
    jsonb_build_object('order_kind','interview_support_addon','accepted_conditions',
      input_conditions || jsonb_build_object('accepted_at', now())))
  returning * into addon;
  insert into public.commerce_v2_order_items(order_id, product_code, quantity, unit_amount_jpy)
    values(addon.id,'interview_support_v1',1,addon.amount_total);
  return to_jsonb(addon);
end;
$$;

create or replace function family_private.guard_refunded_book_gift_redemption()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.experience_contracts
    where order_id=new.commerce_order_id and refund_confirmed_at is not null
      and accepted_purchase_conditions->>'version' in ('book-2026-12-r1','book-2026-12-r2')) then
    raise exception 'このBOOKの贈りものは返金済みです' using errcode='42501';
  end if;
  return new;
end;
$$;

create or replace function public.review_versioned_book_refund(
  input_actor uuid, input_order_number text, input_scope text, input_requested_at timestamptz,
  input_evidence jsonb, input_approve_amount integer default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  sale public.commerce_orders%rowtype;
  contract public.experience_contracts%rowtype;
  consultation public.commerce_v2_consultations%rowtype;
  previous family_private.book_refund_reviews%rowtype;
  collected timestamptz;
  completed timestamptz;
  delivered timestamptz;
  scheduled timestamptz;
  held timestamptz;
  deadline timestamptz;
  cut_off timestamptz;
  gross_support integer;
  net_support integer;
  maximum integer;
  result jsonb;
  policy_version text;
begin
  if not exists (select 1 from public.admin_users where user_id=input_actor and role='owner' and is_active) then
    raise exception '運営管理者の権限が必要です' using errcode='42501';
  end if;
  if input_scope not in ('book','support') or input_scope is null then
    raise exception '返金対象を確認してください' using errcode='22023';
  end if;
  select * into sale from public.commerce_orders where order_number=trim(input_order_number) for update;
  if sale.id is null then raise exception '注文が見つかりません' using errcode='P0002'; end if;
  perform public.require_commerce_mode(sale.stripe_mode);
  select * into contract from public.experience_contracts where order_id=sale.id for update;
  policy_version := case when sale.metadata->>'order_kind' = 'interview_support_addon'
    then coalesce(sale.metadata#>>'{accepted_conditions,version}', contract.accepted_purchase_conditions->>'version')
    else contract.accepted_purchase_conditions->>'version' end;
  if coalesce(policy_version,'') not in ('book-2026-12-r1','book-2026-12-r2') then
    raise exception 'この注文は元の契約条件で確認してください' using errcode='22023';
  end if;
  select * into previous from family_private.book_refund_reviews where order_id=sale.id and scope=input_scope;
  if previous.id is not null then
    if input_approve_amount is not null and input_approve_amount <> previous.amount then
      raise exception '既に確認済みです。登録した金額を変更できません' using errcode='22023';
    end if;
    return jsonb_build_object('id',previous.id,'amount',previous.amount,'status',previous.status,
      'stripe_refund_id',previous.stripe_refund_id,'payment_intent_id',sale.stripe_payment_intent_id);
  end if;
  collected:=coalesce(contract.payment_confirmed_at,sale.purchased_at);
  if sale.status <> 'paid' or sale.stripe_payment_intent_id is null or collected is null
    or input_requested_at is null or input_requested_at<collected or input_requested_at>now() then
    raise exception '支払済みカード注文と返金のお申し出日時を確認してください' using errcode='22023';
  end if;
  if coalesce(sale.refund_amount,0) >
    (select coalesce(sum(amount),0) from family_private.book_refund_reviews where order_id=sale.id and status='succeeded') then
    raise exception '他の経路で発生した返金を先に照合してください' using errcode='22023';
  end if;
  select coalesce(sum(unit_amount_jpy*quantity),0)::integer into gross_support
    from public.commerce_v2_order_items where order_id=sale.id and product_code='interview_support_v1';
  if gross_support>0 and sale.discount_amount>0 and sale.quote_snapshot_v2->>'discount_scope'='entire_order' then
    raise exception '値引きのある複合注文は明細の分配を個別に確認してください' using errcode='22023';
  end if;
  net_support:=least(gross_support,sale.amount_total);
  select * into consultation from public.commerce_v2_consultations where order_id=sale.id;
  held:=coalesce(consultation.first_interview_occurred_at,
    case when sale.includes_base_book and sale.production_method_v2='interview_staff' then contract.production_started_at end);

  if input_scope='book' then
    if (contract.accepted_purchase_conditions->>'voluntary_gift_guarantee') is distinct from 'true' then
      raise exception '任意返金保証対象のギフトをご確認ください' using errcode='22023';
    end if;
    select min(w.confirmed_at) into completed from public.book_work_manifests w where w.book_project_id=contract.book_project_id;
    if completed is not null and completed<=input_requested_at then
      raise exception '完成確定後の申出は任意返金保証の対象外です' using errcode='22023';
    end if;
    select g.claimed_at into delivered from public.gift_orders g where g.commerce_order_id=sale.id
      and g.claimed_by_user_id<>sale.purchaser_user_id;
    if delivered is null and sale.metadata->>'gift_mode'='family_managed' and exists (
      select 1 from public.book_projects p where p.id=contract.book_project_id
        and p.onboarding_preferences->>'subject_consent_confirmed_at' is not null
    ) then delivered:=contract.production_started_at; end if;
    if input_evidence->>'delivered_at' is not null then
      delivered:=least(delivered,(input_evidence->>'delivered_at')::timestamptz);
      if delivered<collected or delivered>now() then raise exception '贈呈日時を確認してください' using errcode='22023'; end if;
    end if;
    deadline:=family_private.book_gift_base_guarantee_deadline(collected,coalesce(delivered,'infinity'::timestamptz));
    if policy_version = 'book-2026-12-r1' then
      cut_off:=(input_evidence->>'booking_confirmed_at')::timestamptz;
      scheduled:=(input_evidence->>'scheduled_at')::timestamptz;
    end if;
    if policy_version = 'book-2026-12-r1' and gross_support>0
       and cut_off between collected and deadline and cut_off<=input_requested_at and scheduled>=cut_off then
      if held is null then
        if input_requested_at>scheduled then
          raise exception '延期・未実施の扱いは運営で個別確認してください' using errcode='22023';
        end if;
        deadline:=greatest(deadline,scheduled);
      else
        deadline:=greatest(deadline,(((held at time zone 'Asia/Tokyo')::date+2)::timestamp
          at time zone 'Asia/Tokyo')-interval '1 microsecond');
      end if;
    end if;
    if input_requested_at>deadline then raise exception '返金保証の期限を過ぎています' using errcode='22023'; end if;
    maximum:=sale.amount_total-net_support;
  else
    scheduled:=(input_evidence->>'scheduled_at')::timestamptz;
    if scheduled is null and held is null and (input_evidence->>'no_booking') is distinct from 'true' then
      raise exception '初回予定日時または未予約を確認してください' using errcode='22023';
    end if;
    if policy_version = 'book-2026-12-r2' then
      cut_off:=((coalesce(scheduled,held) at time zone 'Asia/Tokyo')::date::timestamp at time zone 'Asia/Tokyo');
      deadline:=cut_off-interval '1 microsecond';
      if input_requested_at>=cut_off then
        raise exception '初回インタビュー予定日の当日以降の申出は個別に確認してください' using errcode='22023';
      end if;
    else
      cut_off:=least(scheduled,held);
      if cut_off is not null and input_requested_at>=cut_off then
        raise exception '初回の聞き取り開始以降の申出は個別に確認してください' using errcode='22023';
      end if;
    end if;
    maximum:=net_support;
  end if;
  if maximum<=0 then raise exception '返金対象金額がありません' using errcode='22023'; end if;
  result:=jsonb_build_object('maximum',maximum,'deadline',deadline,'status','eligible','order_number',sale.order_number);
  if input_approve_amount is null then return result; end if;
  if input_approve_amount not between 1 and maximum or (input_scope='book' and input_approve_amount<>maximum)
    or length(trim(coalesce(input_evidence->>'note',''))) not between 8 and 1000 then
    raise exception '返金金額と運営の確認記録をご確認ください' using errcode='22023';
  end if;
  insert into family_private.book_refund_reviews(order_id,scope,operator_id,requested_at,amount,evidence)
    values(sale.id,input_scope,input_actor,input_requested_at,input_approve_amount,
      input_evidence || jsonb_build_object('evaluated_deadline',deadline,'book_confirmed_at',completed))
  returning * into previous;
  return result || jsonb_build_object('id',previous.id,'amount',previous.amount,
    'payment_intent_id',sale.stripe_payment_intent_id,'status',previous.status);
end;
$$;
