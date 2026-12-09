create or replace function public.project_v2_gift_guarantee()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  contract public.experience_contracts%rowtype;
  purchase public.commerce_orders%rowtype;
  delivery_at timestamptz;
begin
  select * into contract from public.experience_contracts where order_id = new.commerce_order_id;
  if contract.order_id is null then return new; end if;
  select * into purchase from public.commerce_orders where id = contract.order_id;
  new.guarantee_starts_at := coalesce(contract.payment_confirmed_at, purchase.purchased_at);
  if contract.accepted_purchase_conditions is null then
    new.guarantee_days := contract.guarantee_days;
    new.guarantee_expires_at := new.guarantee_starts_at + interval '45 days';
    new.guarantee_status := case when contract.refund_confirmed_at is not null then 'refunded'
      when contract.main_experience_started_at is not null then 'continued'
      when new.guarantee_starts_at is null then 'not_started' else 'eligible' end;
    return new;
  end if;

  -- The integer is still required by the gift projection. The versioned
  -- terms and the absolute deadline on the contract determine eligibility.
  new.guarantee_days := 45;
  delivery_at := case when new.claimed_by_user_id <> contract.purchaser_user_id then new.claimed_at
    when purchase.metadata->>'gift_mode' = 'family_managed' and exists (
      select 1 from public.book_projects p where p.id = contract.book_project_id
        and p.onboarding_preferences->>'subject_consent_confirmed_at' is not null
    ) then contract.production_started_at end;
  new.guarantee_expires_at := family_private.book_gift_base_guarantee_deadline(new.guarantee_starts_at,
    coalesce(delivery_at, 'infinity'::timestamptz));
  new.guarantee_status := case when contract.refund_confirmed_at is not null then 'refunded'
    when new.guarantee_starts_at is null then 'not_started'
    when exists (select 1 from public.book_work_manifests w
      where w.book_project_id = contract.book_project_id and w.confirmed_at is not null) then 'continued'
    else 'eligible' end;
  return new;
end;
$$;
