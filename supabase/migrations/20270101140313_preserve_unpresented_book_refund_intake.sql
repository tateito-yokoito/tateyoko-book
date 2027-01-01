begin;

-- Keep the original request time even if the identity needs more evidence.
create table family_private.book_refund_intakes (
  order_id uuid primary key references public.commerce_orders(id),
  requested_at timestamptz not null,
  recorded_by uuid not null references auth.users(id),
  recorded_at timestamptz not null default now()
);
alter table family_private.book_refund_intakes enable row level security;
revoke all on family_private.book_refund_intakes from public, anon, authenticated, service_role;

create function public.versioned_book_refund_intake(
  input_actor uuid, input_order_number text, input_requested_at timestamptz default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  sale public.commerce_orders%rowtype;
  contract public.experience_contracts%rowtype;
  intake family_private.book_refund_intakes%rowtype;
begin
  if not exists (
    select 1 from public.admin_users where user_id = input_actor and role = 'owner' and is_active
  ) then
    raise exception '運営管理者の権限が必要です' using errcode = '42501';
  end if;
  select * into sale from public.commerce_orders where order_number = trim(input_order_number) for update;
  if sale.id is null then raise exception '注文が見つかりません' using errcode = '22023'; end if;
  perform public.require_commerce_mode(sale.stripe_mode);
  select * into intake from family_private.book_refund_intakes where order_id = sale.id;
  if intake.order_id is not null then
    return jsonb_build_object('requestedAt',intake.requested_at,'recordedAt',intake.recorded_at);
  end if;
  if input_requested_at is null then return null; end if;

  select * into contract from public.experience_contracts where order_id = sale.id;
  if sale.order_type <> 'gift' or sale.status <> 'paid'
    or coalesce(contract.payment_confirmed_at,sale.purchased_at) is null
    or input_requested_at < coalesce(contract.payment_confirmed_at,sale.purchased_at)
    or input_requested_at > now()
    or contract.accepted_purchase_conditions->>'version' is distinct from 'book-2026-12-r2'
    or contract.accepted_purchase_conditions->>'voluntary_gift_guarantee' is distinct from 'true'
    or not exists (
      select 1 from public.gift_orders g where g.commerce_order_id = sale.id
        and g.claimed_at is null and g.claimed_by_user_id is null
        and g.recipient_project_id is null and g.delivered_at is null
    ) then
    raise exception '未贈呈の対象注文と、支払い後にお申し出を受けた日時をご確認ください' using errcode = '22023';
  end if;
  insert into family_private.book_refund_intakes(order_id,requested_at,recorded_by)
  values(sale.id,input_requested_at,input_actor)
  returning * into intake;
  return jsonb_build_object('requestedAt',intake.requested_at,'recordedAt',intake.recorded_at);
end;
$$;
revoke all on function public.versioned_book_refund_intake(uuid,text,timestamptz) from public, anon, authenticated;
grant execute on function public.versioned_book_refund_intake(uuid,text,timestamptz) to service_role;

create function public.versioned_book_refund_subject_v2(
  input_actor uuid, input_order_number text, input_action text,
  input_email text, input_subject uuid, input_note text, input_birth_date date
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  sale public.commerce_orders%rowtype;
  contract public.experience_contracts%rowtype;
  gift public.gift_orders%rowtype;
  recorded family_private.book_refund_subject_confirmations%rowtype;
  candidate_ids uuid[];
  candidate uuid;
  candidate_name text;
begin
  if not exists (
    select 1 from public.admin_users where user_id = input_actor and role = 'owner' and is_active
  ) then
    raise exception '運営管理者の権限が必要です' using errcode = '42501';
  end if;
  if input_action is null or input_action not in ('state','lookup','confirm') then
    raise exception '主人公の確認操作を選んでください' using errcode = '22023';
  end if;

  select * into sale from public.commerce_orders where order_number = trim(input_order_number) for update;
  if sale.id is null then raise exception '注文が見つかりません' using errcode = '22023'; end if;
  perform public.require_commerce_mode(sale.stripe_mode);
  select * into contract from public.experience_contracts where order_id = sale.id;
  select * into recorded from family_private.book_refund_subject_confirmations where order_id = sale.id;
  if recorded.subject_person_id is not null and contract.subject_person_id is not null
    and recorded.subject_person_id <> contract.subject_person_id then
    raise exception '照合済みの主人公と受取時の主人公が異なります。返金前に運営で確認してください' using errcode = '22023';
  end if;
  if contract.subject_person_id is not null then
    return jsonb_build_object('status','linked');
  end if;
  if recorded.subject_person_id is not null then
    if input_action = 'confirm' and input_subject is distinct from recorded.subject_person_id then
      raise exception 'この注文の主人公はすでに確認済みです' using errcode = '22023';
    end if;
    return jsonb_build_object('status','confirmed','confirmedAt',recorded.confirmed_at,
      'name',(select display_name from public.persons where id = recorded.subject_person_id));
  end if;

  select * into gift from public.gift_orders where commerce_order_id = sale.id;
  if sale.order_type <> 'gift' or sale.status <> 'paid' or gift.id is null
    or gift.claimed_at is not null or gift.claimed_by_user_id is not null or gift.recipient_project_id is not null
    or gift.delivered_at is not null
    or contract.accepted_purchase_conditions->>'version' is distinct from 'book-2026-12-r2'
    or contract.accepted_purchase_conditions->>'voluntary_gift_guarantee' is distinct from 'true' then
    return jsonb_build_object('status','unavailable');
  end if;
  if input_action = 'state' then return jsonb_build_object('status','required'); end if;

  if input_birth_date is not null then
    if not exists (select 1 from family_private.book_refund_intakes where order_id = sale.id) then
      raise exception '先にお申し出日時を記録してください' using errcode = '22023';
    end if;
    -- The purchaser's existing accessible tree is the lookup boundary.
    -- Use both the gift recipient name and an independently verified full date.
    select array_agg(distinct p.id) into candidate_ids
    from public.persons p
    join public.families f on f.id = p.family_id
    where f.owner_user_id = sale.purchaser_user_id
      and family_private.household_is_open(f.id)
      and p.birth_year = extract(year from input_birth_date)
      and p.birth_month = extract(month from input_birth_date)
      and p.birth_day = extract(day from input_birth_date)
      and regexp_replace(p.display_name, '[[:space:]　]+', '', 'g')
        = regexp_replace(gift.recipient_name, '[[:space:]　]+', '', 'g')
      and not exists (select 1 from public.user_person_links l where l.person_id = p.id and l.role = 'self')
      and not exists (select 1 from family_private.person_dispositions d where d.person_id = p.id);
  else
    select array_agg(distinct p.id) into candidate_ids
    from auth.users u
    join public.user_person_links l on l.user_id = u.id and l.role = 'self'
    join public.persons p on p.id = l.person_id
    where lower(u.email) = lower(trim(input_email)) and u.email_confirmed_at is not null
      and u.deleted_at is null and u.id is distinct from sale.purchaser_user_id
      and regexp_replace(p.display_name, '[[:space:]　]+', '', 'g')
        = regexp_replace(gift.recipient_name, '[[:space:]　]+', '', 'g');
  end if;
  if cardinality(candidate_ids) is distinct from 1 then
    if input_birth_date is not null then
      raise exception '購入者の家系図で一致する既存の人物が1件に定まりません。本人確認待ちのまま保留してください' using errcode = '22023';
    end if;
    raise exception '注文の贈り先と一致する確認済みの登録が1件に定まりません' using errcode = '22023';
  end if;
  candidate := candidate_ids[1];
  select display_name into candidate_name from public.persons where id = candidate;
  if input_action = 'lookup' then
    return jsonb_build_object('status','matched','id',candidate,'name',candidate_name);
  end if;
  if input_subject is distinct from candidate or length(trim(coalesce(input_note,''))) not between 8 and 1000 then
    raise exception '照合した主人公と確認記録をご確認ください' using errcode = '22023';
  end if;

  insert into family_private.book_refund_subject_confirmations(order_id, subject_person_id, confirmed_by, note)
  values(sale.id, candidate, input_actor, trim(input_note))
  returning * into recorded;
  return jsonb_build_object('status','confirmed','name',candidate_name,'confirmedAt',recorded.confirmed_at);
end;
$$;
revoke all on function public.versioned_book_refund_subject_v2(uuid,text,text,text,uuid,text,date) from public, anon, authenticated;
grant execute on function public.versioned_book_refund_subject_v2(uuid,text,text,text,uuid,text,date) to service_role;

-- Keep the previously deployed TEST candidate compatible.
create or replace function public.versioned_book_refund_subject(
  input_actor uuid, input_order_number text, input_action text,
  input_email text default null, input_subject uuid default null, input_note text default null
) returns jsonb language sql security definer set search_path = '' as $$
  select public.versioned_book_refund_subject_v2(
    input_actor,input_order_number,input_action,input_email,input_subject,input_note,null
  );
$$;

commit;
