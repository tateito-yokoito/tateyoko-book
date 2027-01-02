begin;

-- Keep the original quote and contract snapshot as purchased. Only a
-- successful refund of the entire support line can release the remaining BOOK.
create function family_private.initial_book_support_fully_refunded(input_order uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1
    from public.commerce_orders o
    join public.experience_contracts c on c.order_id = o.id
    join family_private.book_refund_reviews r on r.order_id = o.id
      and r.scope = 'support' and r.status = 'succeeded' and r.stripe_refund_id is not null
    where o.id = input_order and o.status = 'paid' and o.order_type = 'self'
      and o.includes_base_book and o.pricing_version = 'v2'
      and o.quote_snapshot_v2->>'production_method' = 'interview_staff'
      and o.stripe_payment_intent_id is not null
      and c.payment_confirmed_at is not null and c.refund_confirmed_at is null
      and c.accepted_purchase_conditions->>'version' in ('book-2026-12-r1', 'book-2026-12-r2')
      and c.production_start_policy = 'explicit'
      and c.base_paid_amount > 0 and o.amount_total - r.amount >= c.base_paid_amount
      and r.amount = (
        select sum(i.unit_amount_jpy::bigint * i.quantity)
        from public.commerce_v2_order_items i
        where i.order_id = o.id and i.product_code = 'interview_support_v1'
      )
  );
$$;

create function family_private.resume_book_after_support_refund(input_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  previous_payment_flow text := current_setting('app.payment_flow', true);
begin
  perform 1 from public.commerce_orders where id = input_order for update;
  if not family_private.initial_book_support_fully_refunded(input_order) then
    return;
  end if;

  perform 1 from public.experience_contracts where order_id = input_order for update;
  perform set_config('app.payment_flow', 'on', true);
  update public.book_projects b set production_method_v2 = 'self_or_family'
    from public.experience_contracts c
    where c.order_id = input_order and c.book_project_id = b.id
      and exists (select 1 from public.commerce_orders o where o.id = c.order_id
        and o.production_method_v2 = 'interview_staff')
      and c.production_started_at is null and c.production_expires_at is null
      and c.refund_confirmed_at is null
      and b.commerce_order_id = c.order_id and b.status = 'active'
      and b.access_status = 'paid' and b.production_method_v2 = 'interview_staff'
      and not exists (
        select 1 from public.commerce_v2_consultations i where i.order_id = input_order
          and (i.first_interview_occurred_at is not null or i.status = 'in_production')
      )
      and not exists (select 1 from book_studio.drafts d where d.project = b.id)
      and not exists (
        select 1 from public.book_work_manifests m where m.book_project_id = b.id
          and m.confirmed_at is not null
      );
  if found then
    -- The production queue requires the effective method on the order and BOOK
    -- to agree. The original quote, order items and accepted terms stay intact.
    update public.commerce_orders set production_method_v2 = 'self_or_family'
      where id = input_order and production_method_v2 = 'interview_staff';
  end if;
  perform set_config('app.payment_flow', coalesce(previous_payment_flow, ''), true);
end;
$$;

create function family_private.resume_book_on_support_refund()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform family_private.resume_book_after_support_refund(new.order_id);
  return new;
end;
$$;

revoke all on function family_private.initial_book_support_fully_refunded(uuid),
  family_private.resume_book_after_support_refund(uuid), family_private.resume_book_on_support_refund()
  from public, anon, authenticated, service_role;

create trigger resume_book_on_support_refund after update of status on family_private.book_refund_reviews
  for each row when (new.scope = 'support' and old.status <> 'succeeded' and new.status = 'succeeded')
  execute function family_private.resume_book_on_support_refund();

-- Keep the remaining BOOK in the regular operations queue after its interview
-- consultation is cancelled. Do not reopen the cancelled interview.
create or replace function public.list_book_operations_progress(input_test boolean)
returns setof jsonb language sql stable security definer set search_path = '' as $$
  select case when (entry->>'started')::boolean
    and not (entry->>'isClosed')::boolean
    and not (entry->>'bookCompleted')::boolean
    and entry->>'bookOpsStatus' is null
    and entry->>'bookId' is not null
    then entry || jsonb_build_object('productionProgress',
      family_private.book_production_counts((entry->>'bookId')::uuid))
    else entry end
  from family_private.list_book_operations_progress(input_test) as cases(original)
  cross join lateral (
    select case when (original->>'interview')::boolean and exists (
      select 1 from public.commerce_orders o
      join public.book_projects b on b.id = o.book_project_id and b.commerce_order_id = o.id
      where o.id = (original->>'orderId')::uuid and b.id = (original->>'bookId')::uuid
        and o.production_method_v2 = 'self_or_family' and b.production_method_v2 = 'self_or_family'
        and family_private.initial_book_support_fully_refunded(o.id)
    ) then original || jsonb_build_object(
      'interview', false, 'interviewStarted', false, 'interviewCanOpen', false,
      'consultationStatus', null, 'isClosed', false
    ) else original end as entry
  ) as progress;
$$;

-- Previously refunded eligible BOOKs use the same transition on rollout.
do $$
declare
  refunded_order uuid;
begin
  for refunded_order in
    select r.order_id
    from family_private.book_refund_reviews r
    join public.book_projects b on b.commerce_order_id = r.order_id
    where r.scope = 'support' and r.status = 'succeeded'
      and b.access_status = 'paid' and b.status = 'active'
      and b.production_method_v2 = 'interview_staff'
    order by r.order_id
  loop
    perform family_private.resume_book_after_support_refund(refunded_order);
  end loop;
end;
$$;

commit;
