-- Keep intake out of order metadata and gift receipts.
create table family_private.book_intake (
 order_id uuid primary key references public.commerce_orders(id) on delete cascade,
 details jsonb not null check (jsonb_typeof(details)='object')
);
alter table family_private.book_intake enable row level security;
revoke all on family_private.book_intake from public,anon,authenticated;

create function public.save_book_intake(input_order uuid,input_actor uuid,input_details jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.commerce_orders where id=input_order and purchaser_user_id=input_actor
  and production_method_v2='interview_staff' and status='checkout_pending' for update;
 if not found or not (input_details ?& array['name','relation','age','contact','format'])
    or coalesce(input_details->>'phone',input_details->>'email','')='' then
   raise exception 'invalid intake';
 end if;
 insert into family_private.book_intake values(input_order,input_details)
 on conflict(order_id) do update set details=excluded.details;
end $$;
revoke all on function public.save_book_intake from public,anon,authenticated;
grant execute on function public.save_book_intake to service_role;

-- Use only the signed-in buyer's paid preferences. No notes or details from other subjects.
create function public.book_intake_defaults(input_actor uuid,input_project uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 with history as (
   select i.details d,o.book_project_id pid,o.purchased_at from family_private.book_intake i
    join public.commerce_orders o on o.id=i.order_id
   where o.purchaser_user_id=input_actor and o.status in ('paid','zero_paid')
 )
 select jsonb_strip_nulls(jsonb_build_object(
   'contact',(select d->>'contact' from history order by purchased_at desc limit 1),
   'phone',(select d->>'phone' from history where d?'phone' order by purchased_at desc limit 1),
   'email',(select d->>'email' from history where d?'email' order by purchased_at desc limit 1),
   'name',(select d->>'name' from history order by purchased_at desc limit 1),
   'time',(select d->>'time' from history where d?'time' order by purchased_at desc limit 1),
   'age',(select d->>'age' from history where pid=input_project order by purchased_at desc limit 1),
   'format',(select d->>'format' from history where pid=input_project order by purchased_at desc limit 1),
   'area',(select d->>'area' from history where pid=input_project and d?'area' order by purchased_at desc limit 1),
   'relation',(select d->>'relation' from history where pid=input_project order by purchased_at desc limit 1),
   'projectContact',(select d->>'contact' from history where pid=input_project order by purchased_at desc limit 1)
 ))
$$;
revoke all on function public.book_intake_defaults from public,anon,authenticated;
grant execute on function public.book_intake_defaults to service_role;

-- Run after the existing add-on trigger and the purchase finalizer have linked their rows.
create function family_private.book_intake_paid() returns trigger language plpgsql security definer set search_path='' as $$
declare
 d jsonb;
 cid uuid;
 summary text;
begin
 if new.status in ('expired','cancelled','failed') then
   delete from family_private.book_intake where order_id=new.id;
   return null;
 end if;
 select details into d from family_private.book_intake where order_id=new.id;
 if not found then return null; end if;
 select consultation_id_v2 into cid from public.commerce_orders where id=new.id;
 summary:=concat_ws(chr(10),
   case when new.metadata->>'order_kind'='interview_support_addon' then '【追加申込み】' else '【新規申込み】' end,
   '人生史の対象：'||(d->>'relation')||'　'||(d->>'age'),
   'インタビュー：'||(d->>'format'),'希望エリア：'||(d->>'area'),
   '初回連絡：'||(d->>'contact'),'連絡時間帯：'||(d->>'time'),'その他：'||nullif(d->>'notes',''));
 if cid is null then
   insert into public.commerce_v2_consultations(requester_user_id,order_type,product_preference,agreed_edition,
     contact_name,contact_phone,contact_email,consent_to_contact,consultation_text,status,agreed_at,order_id,request_key)
   values(new.purchaser_user_id,new.order_type,new.edition_v2,new.edition_v2,d->>'name',d->>'phone',d->>'email',
     true,summary,'paid',now(),new.id,new.id) returning id into cid;
   update public.commerce_orders set consultation_id_v2=cid where id=new.id;
 else
   update public.commerce_v2_consultations set contact_name=d->>'name',contact_phone=d->>'phone',
     contact_email=d->>'email',consultation_text=concat_ws(chr(10),summary,consultation_text),updated_at=now()
     where id=cid and requester_user_id=new.purchaser_user_id and order_id=new.id;
 end if;
 return null;
end $$;
revoke all on function family_private.book_intake_paid from public,anon,authenticated;
create constraint trigger sync_book_intake after update of status on public.commerce_orders
 deferrable initially deferred for each row
 when(old.status='checkout_pending' and new.status in ('paid','zero_paid','expired','cancelled','failed'))
 execute function family_private.book_intake_paid();
