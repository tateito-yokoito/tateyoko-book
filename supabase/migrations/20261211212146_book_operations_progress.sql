begin;
create or replace function public.list_book_operations_progress(input_test boolean)
returns setof jsonb
language sql stable security definer set search_path = ''
as $$
  with applications as (
    select a.*, link.order_id
    from public.individual_web_applications a
    left join lateral (
      select o.id as order_id
      from public.commerce_orders o
      left join family_private.individual_bank_book_activations x
        on x.application_id = a.id and x.order_id = o.id
      where x.order_id is not null or (a.stripe_session_id is not null and o.stripe_checkout_session_id = a.stripe_session_id) or o.metadata->>'application_id' = a.id::text
      order by (x.order_id is not null) desc, o.created_at desc, o.id
      limit 1
    ) link on true
    where a.accepted_at is not null
      and (not input_test or lower(a.applicant->>'email') ~ '@example\.(invalid|test)$')
  ), consultations as (
    select c.*, coalesce(c.order_id, link.id) as linked_order_id
    from public.commerce_v2_consultations c
    left join lateral (
      select o.id from public.commerce_orders o where o.consultation_id_v2 = c.id
      order by (o.status in ('paid','zero_paid','refunded','refund_pending')) desc, o.created_at desc, o.id
      limit 1
    ) link on true
    where (not input_test or lower(c.contact_email) ~ '@example\.(invalid|test)$')
      and not exists (select 1 from applications a
        where a.order_id = coalesce(c.order_id, link.id) or a.id = c.request_key)
  ), intake as (
    select distinct on (a.id) a.id, a.order_id, a.accepted_at as applied_at,
      case when coalesce(a.snapshot->>'source', a.snapshot#>>'{offer,source}') in ('hp_guest_checkout','hp_guest_checkout_test') then 'HP'
           else '個別WEB' end as origin,
      coalesce(nullif(a.applicant->>'name',''), nullif(concat_ws(' ',a.applicant->>'family_name',a.applicant->>'given_name'),'')) as name,
      a.reception_number as reference, a.payment_method as method, a.paid_at, a.due_date::text as due_date,
      a.snapshot->'offer'->>'total' as amount,
      not exists (select 1 from family_private.individual_bank_book_activations x where x.application_id = a.id) as approval_needed,
      exists (select 1 from jsonb_array_elements(case when jsonb_typeof(a.snapshot#>'{offer,items}') = 'array'
        then a.snapshot#>'{offer,items}' else '[]'::jsonb end) item
        where item->>'label' in ('聞き取り・制作サポート','聞き取り・制作サポート（交通費込み）')) as interview,
      null::text as consultation_status, null::timestamptz as interview_at
    from applications a
    union all
    select c.id, c.linked_order_id, c.created_at, '家族アプリ', c.contact_name,
      null, 'card', null, null, null, false, true, c.status, c.first_interview_occurred_at
    from consultations c
    union all
    select o.id, o.id, o.created_at,
      case when o.metadata->>'source' in ('hp_guest_checkout','hp_guest_checkout_test') then 'HP' else '家族アプリ' end,
      coalesce(o.purchaser_name_snapshot,p.display_name,p.name), null,
      coalesce(o.metadata->>'payment_method','card'), null, null, null, false,
      coalesce(o.production_method_v2 = 'interview_staff',false), null, null
    from public.commerce_orders o
    left join public.profiles p on p.id = o.purchaser_user_id
    where (not input_test or lower(coalesce(nullif(o.purchaser_email_snapshot,''),p.email)) ~ '@example\.(invalid|test)$')
      and not exists (select 1 from applications a where a.order_id = o.id or a.id::text = o.metadata->>'application_id')
      and not exists (select 1 from consultations c where c.linked_order_id = o.id or c.id = o.consultation_id_v2)
  )
  select jsonb_build_object(
    'caseId',i.id,'isApplication',exists (select 1 from applications a where a.id=i.id),'orderId',o.id,'bookId',p.id,'bookTitle',p.title,
    'subject',coalesce(nullif(s.display_name,''),g.recipient_name,i.name,'氏名未登録'),
    'applicant',coalesce(i.name,'氏名未登録'),'receiptNumber',coalesce(i.reference,o.order_number),
    'appliedAt',i.applied_at,'paidAt',coalesce(i.paid_at,o.purchased_at),'dueDate',i.due_date,
    'origin',i.origin,'method',i.method,'amount',coalesce(i.amount,o.amount_total::text),
    'gift',coalesce(o.order_type = 'gift',false),'giftClaimed',g.claimed_at is not null,
     'approvalNeeded',i.approval_needed and i.interview,
    'interview',i.interview or coalesce(o.production_method_v2 = 'interview_staff', false) or support.present is true,'consultationStatus',i.consultation_status,'orderStatus',o.status,
    'paid',i.paid_at is not null or coalesce(o.status in ('paid','zero_paid'),false),
    'connected',p.id is not null and (coalesce(o.order_type,'self') <> 'gift' or g.claimed_at is not null),
    'interviewStarted',i.interview_at is not null or linked.first_interview_occurred_at is not null or (i.interview and c.production_started_at is not null and c.production_start_policy = 'explicit'),
    'isClosed',coalesce(o.status in ('cancelled','expired','refunded','refund_pending'), false)
      or coalesce(i.consultation_status in ('cancelled','closed','declined'), false),
    'interviewCanOpen', support.present is true and o.status in ('paid','zero_paid')
      and o.stripe_mode = case when input_test then 'test' else 'live' end
      and p.id is not null and p.access_status = 'paid'
      and c.book_project_id = p.id and c.subject_person_id = p.subject_person_id
      and c.payment_confirmed_at is not null and c.refund_confirmed_at is null
      and completed.id is null
      and not exists (select 1 from public.experience_refund_requests r where r.order_id=o.id),
    'started',case when i.interview then i.interview_at is not null or linked.first_interview_occurred_at is not null
       or (c.production_started_at is not null and c.production_start_policy = 'explicit')
      else c.main_experience_started_at is not null or (c.production_started_at is not null and c.production_start_policy = 'explicit') end,
    'bookCompleted',completed.id is not null,'completedOrderId',review.order_id,
    'bookOpsStatus',review.status, 'bookOpsUpdatedAt',review.updated_at
  )
  from intake i
  left join public.commerce_orders o on o.id = i.order_id
  left join lateral (
    select true as present from public.commerce_v2_order_items item
    where item.order_id = o.id and item.product_code = 'interview_support_v1' limit 1
  ) support on true
  left join public.experience_contracts c on c.order_id = o.id
  left join public.commerce_v2_consultations linked on linked.id = o.consultation_id_v2
  left join lateral (
    select gift.* from public.gift_orders gift where gift.commerce_order_id = o.id
    order by gift.created_at desc, gift.id limit 1
  ) g on true
  left join public.book_projects p on p.id = coalesce(g.recipient_project_id,c.book_project_id,o.book_project_id)
    and p.status = 'active' and coalesce(o.status in ('paid','zero_paid'),false)
  left join public.persons s on s.id = p.subject_person_id
  left join lateral (
    select m.id from public.book_work_manifests m where m.book_project_id = p.id and m.confirmed_at is not null
    order by m.confirmed_at desc,m.id limit 1
  ) completed on true
  left join lateral (
    select b.order_id,b.status,b.updated_at from public.book_ops_cases b where b.book_project_id = p.id and b.work_manifest_id = completed.id
    order by b.created_at desc,b.order_id limit 1
  ) review on true
  order by i.applied_at desc,i.id;
$$;
revoke all on function public.list_book_operations_progress(boolean) from public, anon, authenticated;
grant execute on function public.list_book_operations_progress(boolean) to service_role;
commit;
