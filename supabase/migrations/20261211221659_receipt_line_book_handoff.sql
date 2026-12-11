begin;
create table family_private.receipt_book_claims (
  application_id uuid primary key references public.individual_web_applications(id) on delete restrict,
  claimant uuid not null references auth.users(id),
  code_hash text, issued_at timestamptz, attempts integer not null default 0,
  verified_at timestamptz, order_id uuid unique references public.commerce_orders(id)
);
alter table family_private.receipt_book_claims enable row level security;
revoke all on family_private.receipt_book_claims from public,anon,authenticated;

create function public.receipt_book_handoff(
  input_mode text, input_application uuid, input_actor uuid, input_action text,
  input_hash text default null, input_project uuid default null
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  a public.individual_web_applications%rowtype;
  actor auth.users%rowtype;
  claim family_private.receipt_book_claims%rowtype;
  b public.book_projects%rowtype;
  purchase public.commerce_orders%rowtype;
  approval family_private.individual_bank_book_activations%rowtype;
  subject uuid; family uuid; consultation uuid; question_set uuid;
  choices jsonb; owner_elsewhere boolean;
  item jsonb; code text; label text; edition text; mode text; amount integer;
  total integer := 0; base_amount integer; standard_extra integer := 0; premium_extra integer := 0;
  support_amount integer := 0; quantity integer;
  items jsonb := '[]'::jsonb;
  saved_payment_flow text := current_setting('app.payment_flow',true);
begin
  perform public.require_commerce_mode(input_mode);
  select * into actor from auth.users where id=input_actor and not coalesce(is_anonymous,false)
    and (banned_until is null or banned_until<=now());
  select * into a from public.individual_web_applications where id=input_application and accepted_at is not null
    and paid_at is not null and (
      (payment_method='card' and payment_reference ~ '^pi_[A-Za-z0-9]+$'
        and starts_with(stripe_session_id,'cs_'||input_mode||'_'))
      or (payment_method='bank' and payment_reference like 'bank:%')
    ) for update;
  if actor.id is null or a.id is null then raise insufficient_privilege; end if;
  if input_mode='test' and lower(a.applicant->>'email') !~ '@example\.(invalid|test)$' then
    raise insufficient_privilege;
  end if;
  select * into claim from family_private.receipt_book_claims where application_id=a.id;
  select * into approval from family_private.individual_bank_book_activations where application_id=a.id;
  if a.payment_method='bank' and approval.application_id is null then
    return jsonb_build_object('state','review_required');
  end if;
  if claim.order_id is not null or approval.order_id is not null then
    select * into purchase from public.commerce_orders where id=coalesce(claim.order_id,approval.order_id)
      and status='paid' and purchaser_user_id=actor.id;
    if purchase.id is null then return jsonb_build_object('state','review_required'); end if;
    if exists(select 1 from public.experience_refund_requests where order_id=purchase.id) then
      return jsonb_build_object('state','review_required');
    end if;
    return jsonb_build_object('state','connected','project_id',purchase.book_project_id);
  end if;
  select exists(
    select 1 from auth.users u where u.id<>actor.id and u.email_confirmed_at is not null
      and lower(btrim(u.email))=lower(btrim(a.applicant->>'email'))
  ) into owner_elsewhere;
  if owner_elsewhere then return jsonb_build_object('state','existing_email_account'); end if;

  if input_action='issue' then
    if not exists (select from auth.identities i where i.user_id=actor.id and i.provider='custom:line')
      or not coalesce(input_hash ~ '^[0-9a-f]{64}$',false) then raise insufficient_privilege; end if;
    if claim.issued_at>now()-interval '90 seconds' or claim.verified_at>now()-interval '30 minutes' then
      return jsonb_build_object('state','wait');
    end if;
    insert into family_private.receipt_book_claims(application_id,claimant,code_hash,issued_at)
      values(a.id,actor.id,input_hash,now())
      on conflict(application_id) do update set claimant=excluded.claimant, code_hash=excluded.code_hash,
        issued_at=excluded.issued_at,attempts=0,verified_at=null;
    return jsonb_build_object('state','send');
  end if;
  if input_action='verify' then
    if claim.claimant is distinct from actor.id or claim.code_hash is null or claim.attempts>=5
      or claim.issued_at<now()-interval '10 minutes' then return jsonb_build_object('state','invalid_code'); end if;
    update family_private.receipt_book_claims set attempts=attempts+1 where application_id=a.id;
    if claim.code_hash is distinct from input_hash then return jsonb_build_object('state','invalid_code'); end if;
    update family_private.receipt_book_claims set verified_at=now(),code_hash=null where application_id=a.id
      returning * into claim;
  end if;
  if not coalesce(actor.email_confirmed_at is not null and lower(btrim(actor.email))=lower(btrim(a.applicant->>'email')),false)
    and not coalesce(claim.claimant=actor.id and claim.verified_at>now()-interval '30 minutes',false) then
    return jsonb_build_object('state','needs_code'); end if;

  select coalesce(jsonb_agg(jsonb_build_object('id',bp.id,'title',bp.title) order by bp.created_at,bp.id),'[]'::jsonb)
    into choices from public.book_projects bp
    where bp.owner_user_id=actor.id and bp.status='active' and bp.project_type='koebook'
      and exists(select from public.user_person_links l join public.persons p on p.id=l.person_id
        where l.user_id=actor.id and l.role='self' and p.id=bp.subject_person_id and p.family_id=bp.family_id);
  if input_action in ('status','verify') then return jsonb_build_object('state','verified','books',choices); end if;
  if input_action<>'connect' then raise insufficient_privilege; end if;

  if jsonb_typeof(a.snapshot#>'{offer,items}') is distinct from 'array' then raise invalid_parameter_value; end if;
  for item in select value from jsonb_array_elements(a.snapshot#>'{offer,items}') loop
    label := item->>'label';
    code := item->>'productCode';
    if not coalesce(item->>'amount' ~ '^[0-9]{1,8}$',false) then raise invalid_parameter_value; end if;
    amount := (item->>'amount')::integer;
    quantity := 1;
    if (label in ('スタンダードBOOK（1冊）','プレミアムBOOK（1冊）') or code in ('standard_bundle_v2','premium_bundle_v2'))
        and base_amount is null then
      edition := case when label='スタンダードBOOK（1冊）' or code='standard_bundle_v2' then 'standard' else 'premium' end;
      code := edition||'_bundle_v2';
      base_amount := amount;
    elsif (label in ('聞き取り・制作サポート','聞き取り・制作サポート（交通費込み）') or code='interview_support_v1')
        and support_amount=0 then
      code := 'interview_support_v1';
      support_amount := amount;
    elsif code in ('standard_extra_v2','premium_extra_v2') and coalesce(item->>'quantity' ~ '^[0-9]{1,2}$',false) then
      quantity := (item->>'quantity')::integer;
      if quantity not between 1 and 30 or amount%quantity<>0 then raise invalid_parameter_value; end if;
      if code='standard_extra_v2' then standard_extra := quantity; else premium_extra := quantity; end if;
    else raise exception 'この申込みの明細を運営にご確認ください' using errcode='22023';
    end if;
    if amount<=0 or items @> jsonb_build_array(jsonb_build_object('code',code)) then raise invalid_parameter_value; end if;
    items := items||jsonb_build_array(jsonb_build_object('code',code,'quantity',quantity,'unit',amount/quantity));
    total := total+amount;
  end loop;
  if base_amount is null or total::text is distinct from a.snapshot#>>'{offer,total}'
    or (support_amount>0 and edition<>'premium')
    or (a.payment_method='bank' and approval.approved_total is distinct from total) then raise invalid_parameter_value; end if;
  if exists(select 1 from public.commerce_orders o where
    o.metadata->>'application_id'=a.id::text or (a.stripe_session_id is not null and o.stripe_checkout_session_id=a.stripe_session_id)
    or (a.payment_method='card' and o.stripe_payment_intent_id=a.payment_reference)) then
    return jsonb_build_object('state','review_required');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor.id::text,20261212));
  if input_project is null and jsonb_array_length(choices)=1 then input_project := (choices->0->>'id')::uuid; end if;
  if input_project is null and jsonb_array_length(choices)>1 then
    return jsonb_build_object('state','verified','books',choices);
  end if;
  if input_project is not null then
    select * into b from public.book_projects where id=input_project and owner_user_id=actor.id
      and status='active' and project_type='koebook' for update;
    if b.id is null or not exists(select 1 from public.user_person_links l join public.persons p on p.id=l.person_id
        where l.user_id=actor.id and l.role='self' and p.id=b.subject_person_id and p.family_id=b.family_id)
      then raise insufficient_privilege; end if;
  else
    if (select count(*) from public.user_person_links where user_id=actor.id and role='self')>1 then
      return jsonb_build_object('state','review_required'); end if;
    select p.id,p.family_id into subject,family from public.persons p join public.user_person_links l on l.person_id=p.id
      where l.user_id=actor.id and l.role='self';
    if family is null then
      if exists(select 1 from public.family_memberships where user_id=actor.id and status='active') or
          (select count(*) from public.families where owner_user_id=actor.id)>1 then
        return jsonb_build_object('state','review_required'); end if;
      select id into family from public.families where owner_user_id=actor.id;
      if family is null then
        insert into public.families(owner_user_id,name) values(actor.id,left(a.applicant->>'name',60)||'さんの家族')
          returning id into family;
      end if;
      insert into public.persons(family_id,display_name,family_name,given_name)
        values(family,a.applicant->>'name',a.applicant->>'family_name',a.applicant->>'given_name') returning id into subject;
      insert into public.user_person_links(user_id,person_id,role) values(actor.id,subject,'self');
    end if;
    select * into b from public.book_projects where owner_user_id=actor.id and status='active'
      and project_type='koebook' and subject_person_id=subject and family_id=family order by created_at,id limit 1 for update;
    if b.id is null then
      select id into question_set from public.question_sets where is_default and is_active and product_type='koebook' limit 1;
      if question_set is null then raise invalid_parameter_value; end if;
      insert into public.book_projects(family_id,owner_user_id,subject_person_id,project_type,title,status,base_question_set_id)
        values(family,actor.id,subject,'koebook',left(a.applicant->>'name',60)||'さんのたて糸♾️よこ糸','active',question_set)
        returning * into b;
    end if;
  end if;
  if b.access_status is distinct from 'trial' or b.commerce_order_id is not null or b.purchased_at is not null
    or exists(select 1 from public.commerce_orders where book_project_id=b.id and status in ('paid','zero_paid','checkout_pending','refund_pending'))
    then return jsonb_build_object('state','review_required'); end if;
  mode := case when support_amount>0 then 'interview_staff' else 'self_or_family' end;
  perform set_config('app.payment_flow','on',true);
  insert into public.commerce_orders(purchaser_user_id,book_project_id,order_type,product_code,
    amount_subtotal,amount_total,status,purchased_at,includes_base_book,base_book_amount,edition_v2,production_method_v2,
    pricing_version,stripe_mode,stripe_checkout_session_id,stripe_payment_intent_id,
    standard_extra_copy_count,premium_copy_count,requested_standard_extra_copy_count,requested_premium_copy_count,metadata)
  values(actor.id,b.id,'self',edition||'_bundle_v2',total,total,'paid',a.paid_at,true,base_amount,edition,mode,'v2',input_mode,
    a.stripe_session_id,case when a.payment_method='card' then a.payment_reference end,
    standard_extra,premium_extra,standard_extra,premium_extra,
    jsonb_build_object('application_id',a.id,'payment_method',a.payment_method,'source',coalesce(a.snapshot->>'source','individual_application'),
      'offer',a.snapshot->'offer','documents',a.snapshot->'documents','consents',a.snapshot->'consents','accepted_at',a.accepted_at))
    returning * into purchase;
  insert into public.commerce_v2_order_items(order_id,product_code,quantity,unit_amount_jpy)
    select purchase.id,e->>'code',(e->>'quantity')::integer,(e->>'unit')::integer from jsonb_array_elements(items) e;
  if mode='interview_staff' then
    insert into public.commerce_v2_consultations(requester_user_id,order_type,product_preference,agreed_edition,
      standard_extra_count,premium_extra_count,contact_name,contact_email,contact_phone,consent_to_contact,
      consultation_text,status,agreed_at,order_id,request_key)
    values(actor.id,'self',edition,edition,standard_extra,premium_extra,a.applicant->>'name',a.applicant->>'email',
      a.applicant->>'phone',true,'','paid',a.accepted_at,purchase.id,a.id) returning id into consultation;
    update public.commerce_orders set consultation_id_v2=consultation where id=purchase.id;
  end if;
  insert into public.experience_contracts(order_id,policy_version,book_project_id,subject_person_id,purchaser_user_id,
    purchase_kind,base_paid_amount,payment_confirmed_at,accepted_purchase_conditions,production_start_policy)
  values(purchase.id,'2.1',b.id,b.subject_person_id,actor.id,'self',base_amount,a.paid_at,
    family_private.individual_purchase_conditions(a),
    case when family_private.individual_purchase_conditions(a) is not null then 'explicit' else 'payment' end);
  update public.book_projects set purchaser_user_id=actor.id,commerce_order_id=purchase.id,purchased_at=a.paid_at,
    product_code=edition||'_bundle_v2',access_status='paid',purchased_edition_v2=edition,production_method_v2=mode,
    ordered_standard_extra_copy_count=greatest(ordered_standard_extra_copy_count,standard_extra),
    ordered_premium_copy_count=greatest(ordered_premium_copy_count,premium_extra) where id=b.id;
  update family_private.individual_bank_book_activations set order_id=purchase.id where application_id=a.id;
  insert into family_private.receipt_book_claims(application_id,claimant,order_id) values(a.id,actor.id,purchase.id)
    on conflict(application_id) do update set claimant=excluded.claimant,order_id=excluded.order_id,code_hash=null;
  perform set_config('app.payment_flow',coalesce(saved_payment_flow,''),true);
  return jsonb_build_object('state','connected','project_id',b.id);
end;
$$;
revoke all on function public.receipt_book_handoff(text,uuid,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.receipt_book_handoff(text,uuid,uuid,text,text,uuid) to service_role;
commit;
