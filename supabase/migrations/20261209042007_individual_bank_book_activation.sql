-- A reviewed bank application can be connected to one existing self BOOK.
-- Existing applications are excluded until explicitly approved for this flow.
create table family_private.individual_bank_book_activations (
  application_id uuid primary key references public.individual_web_applications(id) on delete restrict,
  edition text not null check (edition in ('standard', 'premium')),
  approved_total integer not null check (approved_total > 0),
  approved_by uuid not null references auth.users(id) on delete restrict,
  approved_at timestamptz not null default now(),
  order_id uuid unique references public.commerce_orders(id) on delete restrict
);
alter table family_private.individual_bank_book_activations enable row level security;
revoke all on family_private.individual_bank_book_activations from public, anon, authenticated, service_role;

create function public.approve_individual_bank_book(input_application_id uuid,
  input_edition text, input_total integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  applicant public.individual_web_applications%rowtype;
  approval family_private.individual_bank_book_activations%rowtype;
  actor uuid := auth.uid();
begin
  if actor is null or not exists (
    select 1 from public.admin_users a where a.user_id = actor and a.role = 'owner' and a.is_active
  ) then
    raise exception '管理権限がありません' using errcode = '42501';
  end if;
  select * into applicant from public.individual_web_applications where id = input_application_id for update;
  if applicant.paid_at is null or applicant.accepted_at is null
    or applicant.payment_method is distinct from 'bank'
    or applicant.payment_reference not like 'bank:%' or applicant.payment_reference is null
    or applicant.applicant->>'company_name' is not null
    or nullif(applicant.applicant->>'email', '') is null
    or input_edition is null or input_edition not in ('standard', 'premium')
    or input_total is null or input_total <= 0
    or applicant.snapshot#>>'{offer,total}' is distinct from input_total::text
    or jsonb_typeof(applicant.snapshot#>'{offer,items}') is distinct from 'array'
    or jsonb_array_length(applicant.snapshot#>'{offer,items}') <> 1
    or applicant.snapshot#>>'{offer,items,0,amount}' is distinct from input_total::text then
    raise exception '入金済みのBOOK単独申込みを確認してください' using errcode = '22023';
  end if;
  insert into family_private.individual_bank_book_activations
    (application_id, edition, approved_total, approved_by)
  values (input_application_id, input_edition, input_total, actor)
  on conflict (application_id) do nothing;
  select * into approval from family_private.individual_bank_book_activations
    where application_id = input_application_id;
  if approval.edition <> input_edition or approval.approved_total <> input_total then
    raise exception 'この申込みには確認済みの条件があります' using errcode = '22023';
  end if;
end;
$$;

create function public.claim_individual_bank_book(input_receipt_token text, input_project_id uuid)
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
    purchase_kind, base_paid_amount, payment_confirmed_at
  ) values (
    purchase.id, '2.1', project.id, project.subject_person_id, actor,
    'self', approval.approved_total, applicant.paid_at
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

create function public.start_individual_bank_book(input_project_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  contract public.experience_contracts%rowtype;
  started_at timestamptz;
  expiry_date date;
begin
  if actor is null then
    raise exception 'ログインが必要です' using errcode = '42501';
  end if;
  select c.* into contract from public.experience_contracts c
    join family_private.individual_bank_book_activations a on a.order_id = c.order_id
    join public.commerce_orders o on o.id = c.order_id and o.status = 'paid'
    join public.book_projects p on p.id = c.book_project_id and p.commerce_order_id = o.id
    where c.book_project_id = input_project_id and c.purchaser_user_id = actor and p.owner_user_id = actor
      and p.subject_person_id = c.subject_person_id and p.access_status = 'paid' and p.status = 'active'
      and c.payment_confirmed_at is not null and c.refund_confirmed_at is null
      and exists (select 1 from public.user_person_links l where l.user_id = actor
        and l.person_id = p.subject_person_id and l.role = 'self')
    for update of o, c, p;
  if contract.order_id is null or exists (
    select 1 from public.experience_refund_requests where order_id = contract.order_id
  ) then
    raise exception '制作できるBOOKを確認できません' using errcode = '42501';
  end if;
  if contract.production_started_at is null then
    started_at := now();
    expiry_date := ((started_at at time zone 'Asia/Tokyo')::date + interval '1 year')::date;
    if extract(month from started_at at time zone 'Asia/Tokyo') = 2
      and extract(day from started_at at time zone 'Asia/Tokyo') = 29 then
      expiry_date := expiry_date + 1;
    end if;
    update public.experience_contracts set production_started_at = started_at,
      production_expires_at = (expiry_date::timestamp at time zone 'Asia/Tokyo') - interval '1 microsecond'
    where order_id = contract.order_id returning * into contract;
  end if;
  return public.start_paid_starting_chapter(input_project_id, true);
end;
$$;

revoke all on function public.approve_individual_bank_book(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.claim_individual_bank_book(text, uuid) from public, anon, authenticated;
revoke all on function public.start_individual_bank_book(uuid) from public, anon, authenticated;
grant execute on function public.approve_individual_bank_book(uuid, text, integer) to authenticated;
grant execute on function public.claim_individual_bank_book(text, uuid) to authenticated;
grant execute on function public.start_individual_bank_book(uuid) to authenticated;
