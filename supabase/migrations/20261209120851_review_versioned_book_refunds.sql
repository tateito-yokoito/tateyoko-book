create table family_private.book_refund_reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.commerce_orders(id),
  scope text not null check (scope in ('book','support')),
  operator_id uuid not null references auth.users(id),
  requested_at timestamptz not null,
  amount integer not null check (amount > 0),
  evidence jsonb not null,
  stripe_refund_id text unique,
  status text not null default 'approved' check (status in ('approved','pending','succeeded','failed')),
  created_at timestamptz not null default now(),
  unique(order_id,scope)
);
revoke all on family_private.book_refund_reviews from public, anon, authenticated;

create function public.review_versioned_book_refund(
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
  if contract.accepted_purchase_conditions->>'version' is distinct from 'book-2026-12-r1'
    and (sale.metadata->>'order_kind' = 'interview_support_addon'
       and sale.metadata#>>'{accepted_conditions,version}' = 'book-2026-12-r1') is not true then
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
  scheduled:=(input_evidence->>'scheduled_at')::timestamptz;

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
    cut_off:=(input_evidence->>'booking_confirmed_at')::timestamptz;
    if gross_support>0 and cut_off between collected and deadline and cut_off<=input_requested_at
       and scheduled>=cut_off then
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
    if scheduled is null and held is null and (input_evidence->>'no_booking') is distinct from 'true' then
      raise exception '初回予定日時または未予約を確認してください' using errcode='22023';
    end if;
    cut_off:=least(scheduled,held);
    if cut_off is not null and input_requested_at>=cut_off then
      raise exception '初回の聞き取り開始以降の申出は個別に確認してください' using errcode='22023';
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

create function public.confirm_versioned_book_refund(
  input_review uuid, input_processor_id text, input_status text, input_amount integer, input_payment_intent text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  review family_private.book_refund_reviews%rowtype;
  sale public.commerce_orders%rowtype;
  contract public.experience_contracts%rowtype;
  total integer;
begin
  select * into sale from public.commerce_orders where id=(
    select order_id from family_private.book_refund_reviews where id=input_review) for update;
  perform public.require_commerce_mode(sale.stripe_mode);
  select * into review from family_private.book_refund_reviews where id=input_review for update;
  if review.id is null or input_processor_id is null or input_amount is distinct from review.amount
    or input_payment_intent is distinct from sale.stripe_payment_intent_id
    or (review.stripe_refund_id is not null and review.stripe_refund_id<>input_processor_id)
    or input_status is null or input_status not in ('pending','succeeded','failed') then
    raise exception 'Stripeの返金記録が注文と一致しません' using errcode='22023';
  end if;
  if review.status='succeeded' or (review.status='failed' and input_status='pending') then
    return jsonb_build_object('status',review.status,'id',review.id);
  end if;
  update family_private.book_refund_reviews set stripe_refund_id=input_processor_id,status=input_status where id=review.id;
  if input_status='succeeded' then
    select sum(amount)::integer into total from family_private.book_refund_reviews where order_id=sale.id and status='succeeded';
    update public.commerce_orders set refund_amount=greatest(coalesce(refund_amount,0),total),
      refunded_at=coalesce(refunded_at,now()),status=case when total>=amount_total then 'refunded' else status end
      where id=sale.id;
    if review.scope='book' then
      update public.experience_contracts set refund_confirmed_at=coalesce(refund_confirmed_at,now()),
        export_available_until=coalesce(export_available_until,now()+interval '30 days') where order_id=sale.id returning * into contract;
      perform set_config('app.payment_flow','on',true);
      update public.book_projects set access_status='refunded' where id=contract.book_project_id and commerce_order_id=sale.id;
    else
      update public.commerce_v2_consultations set status='cancelled',updated_at=now()
        where order_id=sale.id and status='paid';
    end if;
  end if;
  return jsonb_build_object('status',input_status,'id',review.id);
end;
$$;

revoke all on function public.review_versioned_book_refund(uuid,text,text,timestamptz,jsonb,integer),
  public.confirm_versioned_book_refund(uuid,text,text,integer,text) from public,anon,authenticated;
grant execute on function public.review_versioned_book_refund(uuid,text,text,timestamptz,jsonb,integer),
  public.confirm_versioned_book_refund(uuid,text,text,integer,text) to service_role;


-- A BOOK refund can leave the interview line paid on the same Stripe order.
-- Prevent redemption of the refunded BOOK even when the order total remains paid.
create function family_private.guard_refunded_book_gift_redemption()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.experience_contracts
    where order_id=new.commerce_order_id and refund_confirmed_at is not null
      and accepted_purchase_conditions->>'version'='book-2026-12-r1') then
    raise exception 'このBOOKの贈りものは返金済みです' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function family_private.guard_refunded_book_gift_redemption() from public,anon,authenticated;

create trigger guard_refunded_book_gift_redemption
before update of claimed_at,recipient_project_id on public.gift_orders
for each row when (new.claimed_at is not null and
  (old.claimed_at is distinct from new.claimed_at or old.recipient_project_id is distinct from new.recipient_project_id))
execute function family_private.guard_refunded_book_gift_redemption();
