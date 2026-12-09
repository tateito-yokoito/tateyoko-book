create or replace function public.record_individual_interview_started(input_consultation_id uuid, input_occurred_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  consultation public.commerce_v2_consultations%rowtype;
  contract public.experience_contracts%rowtype;
  local_start date;
  expiry_date date;
begin
  if not exists (select 1 from public.admin_users a where a.user_id=actor and a.role='owner' and a.is_active) then
    raise exception '管理権限がありません' using errcode='42501';
  end if;
  select * into consultation from public.commerce_v2_consultations
    where id=input_consultation_id and status in ('paid','in_production') for update;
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
