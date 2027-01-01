begin;

-- Identifying the subject for the guarantee does not redeem the gift or
-- populate the production contract's subject before the actual gift claim.
create table family_private.book_refund_subject_confirmations (
  order_id uuid primary key references public.commerce_orders(id),
  subject_person_id uuid not null references public.persons(id),
  confirmed_by uuid not null references auth.users(id),
  confirmed_at timestamptz not null default now(),
  note text not null check (length(trim(note)) between 8 and 1000)
);
alter table family_private.book_refund_subject_confirmations enable row level security;
revoke all on family_private.book_refund_subject_confirmations from public, anon, authenticated, service_role;

-- Store the identity used when each new review reserves the guarantee.
alter table family_private.book_refund_reviews
  add column subject_person_id uuid references public.persons(id);
create index book_refund_reviews_subject_idx
  on family_private.book_refund_reviews (subject_person_id)
  where scope = 'book' and status <> 'failed';

create function public.versioned_book_refund_subject(
  input_actor uuid, input_order_number text, input_action text,
  input_email text default null, input_subject uuid default null, input_note text default null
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

  -- Match an independently verified, registered contact and the order's
  -- recipient name. A name alone, or a second person under the account,
  -- cannot be used to reserve or consume the guarantee.
  select array_agg(distinct p.id) into candidate_ids
  from auth.users u
  join public.user_person_links l on l.user_id = u.id and l.role = 'self'
  join public.persons p on p.id = l.person_id
  where lower(u.email) = lower(trim(input_email)) and u.email_confirmed_at is not null
    and u.deleted_at is null and u.id is distinct from sale.purchaser_user_id
    and regexp_replace(p.display_name, '[[:space:]　]+', '', 'g')
      = regexp_replace(gift.recipient_name, '[[:space:]　]+', '', 'g');
  if cardinality(candidate_ids) is distinct from 1 then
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
revoke all on function public.versioned_book_refund_subject(uuid,text,text,text,uuid,text) from public, anon, authenticated;
grant execute on function public.versioned_book_refund_subject(uuid,text,text,text,uuid,text) to service_role;

create or replace function family_private.enforce_book_gift_refund_once()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  subject_id uuid;
  checked_subject uuid;
  versioned boolean := tg_table_schema = 'family_private';
begin
  if versioned then
    if new.scope <> 'book' then return new; end if;
    select subject_person_id into subject_id from public.experience_contracts where order_id = new.order_id;
    select subject_person_id into checked_subject
      from family_private.book_refund_subject_confirmations where order_id = new.order_id;
    if subject_id is not null and checked_subject is not null and subject_id <> checked_subject then
      raise exception '照合済みの主人公と受取時の主人公が異なります。返金前に運営で確認してください' using errcode = '22023';
    end if;
    subject_id := coalesce(subject_id, checked_subject);
    if subject_id is null then
      raise exception '主人公を確認してからBOOKの返金を処理してください' using errcode = '22023';
    end if;
    new.subject_person_id := subject_id;
  else
    subject_id := new.subject_person_id;
    if subject_id is null then return new; end if;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(subject_id::text, 0));
  if (versioned and exists (
      select 1 from public.experience_refund_requests previous
      where previous.subject_person_id = subject_id and previous.order_id <> new.order_id
    )) or exists (
      select 1 from family_private.book_refund_reviews previous
      left join public.experience_contracts contract on contract.order_id = previous.order_id
      where coalesce(previous.subject_person_id, contract.subject_person_id) = subject_id
        and previous.order_id <> new.order_id
        and previous.scope = 'book' and previous.status <> 'failed'
    ) then
    raise exception '同じ主人公のBOOK返金保証は既に利用されています' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- A gift cannot be accepted while a BOOK refund is reserved or after it is
-- refunded, even when an unrefunded support line keeps the order “paid”.
create or replace function family_private.guard_refunded_book_gift_redemption()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.experience_contracts where order_id = new.commerce_order_id
      and refund_confirmed_at is not null
      and accepted_purchase_conditions->>'version' in ('book-2026-12-r1','book-2026-12-r2')
  ) then
    raise exception 'このBOOKの贈りものは返金済みです' using errcode = '42501';
  end if;
  if exists (
    select 1 from family_private.book_refund_reviews review
    join family_private.book_refund_subject_confirmations identification on identification.order_id = review.order_id
    where review.order_id = new.commerce_order_id and review.scope = 'book'
      and review.status in ('approved','pending')
  ) then
    raise exception 'このBOOKの返金を処理中です' using errcode = '42501';
  end if;
  return new;
end;
$$;

commit;
