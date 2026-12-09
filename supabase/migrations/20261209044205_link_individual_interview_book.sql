alter table family_private.individual_bank_book_activations
  add column interview_total integer not null default 0
  check (interview_total >= 0 and interview_total < approved_total);

-- Only reviewed BOOK+interview quotes qualify. Accepted snapshots are
-- immutable and remain the source of truth for amounts and consent.
create function public.approve_individual_interview_book(input_application_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  application public.individual_web_applications%rowtype;
  approval family_private.individual_bank_book_activations%rowtype;
  actor uuid := auth.uid();
begin
  if not exists (select 1 from public.admin_users where user_id = actor and role = 'owner' and is_active) then
    raise exception '管理権限がありません' using errcode = '42501';
  end if;
  select * into application from public.individual_web_applications
    where id = input_application_id for update;
  if application.accepted_at is null or application.paid_at is null
    or application.payment_method is distinct from 'bank'
    or not coalesce(application.payment_reference like 'bank:%', false)
    or nullif(application.applicant->>'email', '') is null
    or application.snapshot#>>'{offer,total}' is distinct from '95000'
    or jsonb_typeof(application.snapshot#>'{offer,items}') is distinct from 'array'
    or jsonb_array_length(application.snapshot#>'{offer,items}') <> 2
    or not (application.snapshot#>'{offer,items}' @>
      '[{"label":"プレミアムBOOK（1冊）","amount":65000},{"label":"聞き取り・制作サポート（交通費込み）","amount":30000}]') then
    raise exception '入金済みのプレミアムBOOKと聞き取りの見積もりを確認してください' using errcode = '22023';
  end if;
  insert into family_private.individual_bank_book_activations
    (application_id, edition, approved_total, interview_total, approved_by)
  values (application.id, 'premium', 95000, 30000, actor)
  on conflict (application_id) do nothing;
  select * into approval from family_private.individual_bank_book_activations where application_id = application.id;
  if approval.edition <> 'premium' or approval.approved_total <> 95000 or approval.interview_total <> 30000 then
    raise exception 'この申込みには確認済みの条件があります' using errcode = '22023';
  end if;
end;
$$;

-- The Edge function resolves the original or reissued receipt capability and
-- verifies the login. The email, verified identity and project are rechecked
-- here, under the application and project locks.
create function public.connect_individual_interview_book(input_application_id uuid,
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
    where application_id = application.id and interview_total = 30000 and approved_total = 95000 for update;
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
    production_method_v2, pricing_version, metadata
  ) values (
    input_actor, project.id, 'self', 'premium_bundle_v2', 95000, 95000,
    'paid', application.paid_at, true, 65000, 'premium', 'interview_staff', 'v2',
    '{"payment_method":"bank","source":"individual_application"}'::jsonb
  ) returning * into purchase;
  insert into public.commerce_v2_order_items (order_id, product_code, quantity, unit_amount_jpy)
    values (purchase.id, 'premium_bundle_v2', 1, 65000), (purchase.id, 'interview_support_v1', 1, 30000);
  insert into public.commerce_v2_consultations (
    requester_user_id, order_type, product_preference, agreed_edition,
    contact_name, contact_email, contact_phone, consent_to_contact, consultation_text,
    status, agreed_at, order_id, request_key
  ) values (
    input_actor, 'self', 'premium', 'premium', application.applicant->>'name',
    application.applicant->>'email', application.applicant->>'phone', true, input_availability,
    'paid', application.accepted_at, purchase.id, application.id
  ) returning id into consultation_id;
  update public.commerce_orders set consultation_id_v2 = consultation_id where id = purchase.id;
  insert into public.experience_contracts (
    order_id, policy_version, book_project_id, subject_person_id, purchaser_user_id,
    purchase_kind, base_paid_amount, payment_confirmed_at
  ) values (
    purchase.id, '2.1', project.id, project.subject_person_id, input_actor,
    'self', 65000, application.paid_at
  );
  update public.book_projects set
    purchaser_user_id = input_actor, commerce_order_id = purchase.id, purchased_at = application.paid_at,
    product_code = 'premium_bundle_v2', access_status = 'paid', purchased_edition_v2 = 'premium',
    production_method_v2 = 'interview_staff'
  where id = project.id;
  update family_private.individual_bank_book_activations set order_id = purchase.id where application_id = application.id;
  perform set_config('app.payment_flow', coalesce(previous_payment_setting, ''), true);
  return jsonb_build_object('project_id', project.id, 'order_id', purchase.id, 'consultation_id', consultation_id);
end;
$$;

revoke all on function public.approve_individual_interview_book(uuid) from public, anon, authenticated;
grant execute on function public.approve_individual_interview_book(uuid) to authenticated;
revoke all on function public.connect_individual_interview_book(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.connect_individual_interview_book(uuid, uuid, uuid, text) to service_role;
