-- Serialize a new base-BOOK Checkout with an individual bank claim on the
-- same project. The claim holds this row lock while checking pending orders.
create function family_private.guard_individual_bank_book_checkout()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.book_projects where id = new.book_project_id for update;
  if exists (
    select 1 from family_private.individual_bank_book_activations a
    join public.commerce_orders o on o.id = a.order_id
    where o.book_project_id = new.book_project_id and o.status in ('paid', 'refund_pending')
  ) then
    raise exception 'このBOOKには入金済みの注文があります' using errcode = '23505';
  end if;
  return new;
end;
$$;

revoke all on function family_private.guard_individual_bank_book_checkout() from public, anon, authenticated, service_role;
create trigger guard_individual_bank_book_checkout
before insert on public.commerce_orders for each row
when (new.book_project_id is not null and new.order_type = 'self'
  and new.includes_base_book and new.status in ('checkout_pending', 'paid', 'zero_paid'))
execute function family_private.guard_individual_bank_book_checkout();
