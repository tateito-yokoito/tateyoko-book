-- Additional interview support only. Never store the submitted code in a snapshot.
create function public.interview_addon_retest(input_project uuid, input_actor uuid,
 input_code text, input_expected jsonb default null, input_conditions jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 base jsonb; eligibility jsonb; offer jsonb; sale public.commerce_orders%rowtype;
 cid constant uuid := 'd0ab9a62-4765-4489-9447-a50270edc0b3';
 did constant uuid := '837148c1-19a6-43f2-a5d8-b9291ef5df9f';
 pending_id uuid;
begin
 if input_actor is null or input_actor='00000000-0000-0000-0000-000000000001' or length(input_code)>64 then
   raise exception 'invalid account'; end if;
 if input_expected is not null then
   perform 1 from public.book_projects where id=input_project for update;
   perform 1 from public.discount_codes where id=did for update;
   perform 1 from public.discount_campaigns where id=cid for update;
 end if;
 base:=public.get_book_interview_addon_quote(input_project,input_actor);
 if base->>'status' is distinct from 'available' or (base->>'amount_total')::int<>30000 then
   raise exception 'unavailable'; end if;
 select o.id into pending_id from public.commerce_orders o
   join public.discount_redemptions r on r.commerce_order_id=o.id and r.status='pending'
   join public.discount_codes d on d.id=r.discount_code_id and d.is_active and d.expires_at>now()
   join public.discount_campaigns c on c.id=d.campaign_id and c.status='active' and c.ends_at>now()
   where o.book_project_id=input_project and o.status='checkout_pending'
   and o.metadata->>'order_kind'='interview_support_addon' and o.purchaser_user_id=input_actor
   and d.id=did and c.id=cid and d.normalized_code=public.normalize_discount_code(input_code)
   and r.purchaser_user_id=input_actor and r.campaign_id=cid and o.discount_code_id=did
   and now()<timestamptz '2027-01-08 00:00+09';
 if pending_id is null then
   -- Same authenticated eligibility, validity window and pending + redeemed quota as initial purchase.
   eligibility:=public.get_commerce_v2_quote(base->>'edition','interview_staff',0,0,input_actor,input_code,null);
   if (eligibility->>'discount_code_id')::uuid is distinct from did or (eligibility->>'campaign_id')::uuid is distinct from cid
     or eligibility->>'amount_total' is distinct from '1000' then raise exception 'invalid discount'; end if;
 end if;
 offer:=base||jsonb_build_object('amount_total',1000,'discount_amount',29000);
 if input_expected is null then return offer; end if;
 if offer is distinct from input_expected or input_conditions->>'version' is distinct from 'book-2026-12-r2' then
   raise exception 'quote changed'; end if;
 if pending_id is not null then
   select * into sale from public.commerce_orders where id=pending_id and status='checkout_pending' for update;
   if sale.quote_snapshot_v2 is distinct from offer then raise exception 'pending mismatch'; end if;
   return to_jsonb(sale);
 end if;
 if exists(select from public.commerce_orders where book_project_id=input_project and status='checkout_pending'
   and metadata->>'order_kind'='interview_support_addon') then raise exception 'pending mismatch'; end if;
 select * into sale from jsonb_populate_record(null::public.commerce_orders,
   public.create_book_interview_addon_order(input_project,input_actor,base,input_conditions));
 update public.commerce_orders set discount_code_id=did,discount_amount=29000,amount_total=1000,quote_snapshot_v2=offer
   where id=sale.id and status='checkout_pending' and stripe_checkout_session_id is null returning * into strict sale;
 insert into public.discount_redemptions(discount_code_id,campaign_id,commerce_order_id,purchaser_user_id,amount_discounted)
 values(did,cid,sale.id,input_actor,29000);
 return to_jsonb(sale);
end;
$$;
revoke all on function public.interview_addon_retest(uuid,uuid,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.interview_addon_retest(uuid,uuid,text,jsonb,jsonb) to service_role;
