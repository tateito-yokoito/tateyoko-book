-- A separate order for support never creates a BOOK, grants storage quota,
-- or changes the original BOOK's agreement or production dates.
create unique index one_active_interview_support_addon_per_book
  on public.commerce_orders (book_project_id)
  where metadata->>'order_kind' = 'interview_support_addon'
    and status in ('checkout_pending', 'paid', 'refund_pending');

create function public.get_book_interview_addon_quote(input_project uuid, input_actor uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  book public.book_projects%rowtype;
  base public.commerce_orders%rowtype;
  product public.commerce_products%rowtype;
  addon public.commerce_orders%rowtype;
begin
  select * into book from public.book_projects where id = input_project and status = 'active';
  if input_actor is null or book.id is null
    or not (book.owner_user_id = input_actor or coalesce(public.family_creator(book.id, input_actor), false))
    or public.book_completion_supporter_only(book.id, input_actor) then
    raise exception 'このBOOKの購入権限を確認できません' using errcode = '42501';
  end if;
  select * into base from public.commerce_orders where id = book.commerce_order_id
    and book_project_id = book.id and includes_base_book and status in ('paid', 'zero_paid');
  if book.access_status not in ('paid', 'gifted') or base.id is null
    or exists (select 1 from public.book_work_manifests w where w.book_project_id = book.id and w.confirmed_at is not null) then
    raise exception '制作中の購入済みBOOKを選んでください' using errcode = '22023';
  end if;
  if base.production_method_v2 = 'interview_staff' then
    return jsonb_build_object('status', 'included');
  end if;
  select * into addon from public.commerce_orders o where o.book_project_id = book.id
    and o.metadata->>'order_kind' = 'interview_support_addon'
    and o.status in ('checkout_pending','paid','refund_pending');
  if addon.status in ('paid','refund_pending') then
    return jsonb_build_object('status', addon.status);
  end if;
  if addon.id is not null and addon.purchaser_user_id <> input_actor then
    return jsonb_build_object('status', 'in_progress');
  end if;
  select * into product from public.commerce_products where product_code = 'interview_support_v1'
    and is_active and currency = 'jpy' and tax_included and amount_jpy > 0;
  if product.product_code is null then raise exception 'サポート料金を確認できません' using errcode = 'P0002'; end if;
  return jsonb_build_object('status', 'available', 'amount_total', product.amount_jpy,
    'amount_subtotal', product.amount_jpy, 'discount_amount', 0, 'currency', product.currency,
    'lines', jsonb_build_array(jsonb_build_object('product_code', product.product_code, 'quantity', 1,
      'unit_amount_jpy', product.amount_jpy, 'line_amount_jpy', product.amount_jpy)),
    'edition', coalesce(book.purchased_edition_v2, base.edition_v2, 'standard'));
end;
$$;

create function public.create_book_interview_addon_order(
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
    or input_conditions->>'version' is distinct from 'book-2026-12-r1' then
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

create function family_private.connect_paid_interview_addon()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  consultation_id uuid;
  contact text;
begin
  if (old.status = 'checkout_pending' and old.stripe_checkout_session_id is not null
    and new.stripe_checkout_session_id = old.stripe_checkout_session_id
    and new.stripe_mode = old.stripe_mode and new.stripe_payment_intent_id is not null
    and new.amount_total = old.amount_total and new.purchased_at is not null) is not true then
    raise exception 'Payment does not match the interview support order';
  end if;
  select email into contact from auth.users where id = new.purchaser_user_id;
  insert into public.commerce_v2_consultations (
    requester_user_id, order_type, product_preference, agreed_edition, contact_name, contact_email,
    consent_to_contact, consultation_text, status, agreed_at, order_id, request_key
  ) values (
    new.purchaser_user_id,'self',new.edition_v2,new.edition_v2,'BOOKの購入者',contact,
    true,'購入済みBOOKへの聞き取り制作サポート追加。初回の日程を購入者へご案内ください。',
    'paid', new.purchased_at, new.id, new.id
  ) returning id into consultation_id;
  update public.commerce_orders set consultation_id_v2 = consultation_id where id = new.id;
  return null;
end;
$$;

create trigger connect_paid_interview_addon after update of status on public.commerce_orders
for each row when (old.status is distinct from new.status and new.status = 'paid'
  and new.metadata->>'order_kind' = 'interview_support_addon')
execute function family_private.connect_paid_interview_addon();

revoke all on function public.get_book_interview_addon_quote(uuid,uuid),
  public.create_book_interview_addon_order(uuid,uuid,jsonb,jsonb),
  family_private.connect_paid_interview_addon() from public, anon, authenticated;
grant execute on function public.get_book_interview_addon_quote(uuid,uuid),
  public.create_book_interview_addon_order(uuid,uuid,jsonb,jsonb) to service_role;

alter table public.commerce_v2_consultations add column first_interview_occurred_at timestamptz;

create or replace function public.record_individual_interview_started(input_consultation_id uuid, input_occurred_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  consultation public.commerce_v2_consultations%rowtype;
  contract public.experience_contracts%rowtype;
  local_start date;
  expiry_date date;
  addon public.commerce_orders%rowtype;
begin
  if not exists (select 1 from public.admin_users a where a.user_id=actor and a.role='owner' and a.is_active) then
    raise exception '管理権限がありません' using errcode='42501';
  end if;
  select * into consultation from public.commerce_v2_consultations
    where id=input_consultation_id and status in ('paid','in_production') for update;
  select o.* into addon from public.commerce_orders o
    where o.id = consultation.order_id and o.consultation_id_v2 = consultation.id
      and o.metadata->>'order_kind' = 'interview_support_addon' and o.status = 'paid' for update;
  if addon.id is not null then
    if consultation.production_consent_at is null
      or input_occurred_at is null or input_occurred_at > now()
      or input_occurred_at < greatest(addon.purchased_at, consultation.production_consent_at) then
      raise exception '本人同意と初回の聞き取り実施日時をご確認ください' using errcode = '22023';
    end if;
    if consultation.first_interview_occurred_at is null then
      update public.commerce_v2_consultations set status='in_production',
        first_interview_occurred_at=input_occurred_at, updated_at=now()
      where id=consultation.id returning * into consultation;
    end if;
    select c.* into contract from public.experience_contracts c
      join public.book_projects p on p.commerce_order_id=c.order_id
      where p.id=addon.book_project_id and c.refund_confirmed_at is null for update of c;
    if contract.order_id is not null and contract.production_started_at is null
      and contract.accepted_purchase_conditions is not null then
      local_start := (consultation.first_interview_occurred_at at time zone 'Asia/Tokyo')::date;
      expiry_date := (local_start + interval '1 year')::date;
      if to_char(local_start,'MM-DD')='02-29' then expiry_date:=expiry_date+1; end if;
      update public.experience_contracts set production_started_at=consultation.first_interview_occurred_at,
        production_expires_at=(expiry_date::timestamp at time zone 'Asia/Tokyo')-interval '1 microsecond'
      where order_id=contract.order_id returning * into contract;
    end if;
    return jsonb_build_object('first_interview_occurred_at', consultation.first_interview_occurred_at,
      'production_started_at', contract.production_started_at, 'production_expires_at', contract.production_expires_at);
  end if;
  select c.* into contract from public.experience_contracts c
    join public.commerce_orders o on o.id=c.order_id and o.consultation_id_v2=consultation.id
      and o.status in ('paid','zero_paid')
    left join family_private.individual_bank_book_activations a on a.order_id=o.id and a.interview_total>0
    where c.order_id=consultation.order_id and c.payment_confirmed_at is not null
      and c.book_project_id is not null
      and (a.order_id is not null or (c.accepted_purchase_conditions is not null
        and o.production_method_v2 = 'interview_staff' and o.book_project_id = c.book_project_id))
      and c.refund_confirmed_at is null for update of c,o;
  if contract.order_id is null or consultation.production_consent_at is null
    or exists (select 1 from public.experience_refund_requests r where r.order_id=contract.order_id) then
    raise exception '入金と本人同意を確認してください' using errcode='22023';
  end if;
  if contract.production_started_at is not null then
    return jsonb_build_object('production_started_at',contract.production_started_at,
      'production_expires_at',contract.production_expires_at);
  end if;
  if input_occurred_at is null or input_occurred_at > now()
    or input_occurred_at < greatest(contract.payment_confirmed_at,consultation.production_consent_at) then
    raise exception '初回インタビューを実施した日時を確認してください' using errcode='22023';
  end if;
  local_start := (input_occurred_at at time zone 'Asia/Tokyo')::date;
  expiry_date := (local_start + interval '1 year')::date;
  if extract(month from local_start)=2 and extract(day from local_start)=29 then
    expiry_date := expiry_date + 1;
  end if;
  update public.experience_contracts set production_started_at=input_occurred_at,
    production_expires_at=(expiry_date::timestamp at time zone 'Asia/Tokyo')-interval '1 microsecond'
    where order_id=contract.order_id returning * into contract;
  update public.commerce_v2_consultations set status='in_production',updated_at=now()
    where id=consultation.id;
  return jsonb_build_object('production_started_at',contract.production_started_at,
    'production_expires_at',contract.production_expires_at);
end;
$$;
