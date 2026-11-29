begin;

-- Project roles determine payment independently of whether a project is ready to complete.
create function public.can_charge_book_completion(input_project_id uuid, input_actor_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select input_actor_id is not null and exists (
    select 1 from public.book_projects p where p.id = input_project_id and (
      p.owner_user_id = input_actor_id or public.family_subject(p.id, input_actor_id) or exists (
        select 1 from public.project_supporters ps
        where ps.book_project_id = p.id and ps.supporter_user_id = input_actor_id
          and ps.status = 'active' and ps.can_build_book
          and ps.meta_json->>'support_role' in ('facilitator', 'co_manager')
          and (not public.family_managed(p.id) or public.family_production_supporter(p.id,input_actor_id))
      )
    )
  );
$$;

create function public.book_completion_supporter_only(input_project_id uuid, input_actor_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select not public.can_charge_book_completion(input_project_id,input_actor_id) and exists (
    select 1 from public.project_supporters ps
    where ps.book_project_id = input_project_id and ps.supporter_user_id = input_actor_id
      and ps.status = 'active'
  );
$$;

create function public.book_answer_can_be_included(input_answer_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (
    select 1 from public.answers a
    where a.id = input_answer_id and a.access_override is distinct from 'private_forever'
      and not coalesce(a.answer_personal_only, false)
      and not exists (select 1 from public.family_ring_story_editions e
        where e.answer_id = a.id and e.visibility = 'private')
      and not exists (select 1 from public.person_story_book_links l
        join public.family_free_stories s on s.id = l.story_id
        where l.answer_id = a.id and s.visibility = 'private')
  );
$$;

create function public.book_video_can_be_included(input_answer_id uuid,input_prompt text,input_project_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select case when input_answer_id is null then input_prompt in ('current_self','memory','message','free','custom')
    else exists (select 1 from public.answers a where a.id = input_answer_id
      and a.book_project_id = input_project_id and public.book_answer_can_be_included(a.id))
  end;
$$;

revoke all on function public.can_charge_book_completion(uuid,uuid),
  public.book_completion_supporter_only(uuid,uuid), public.book_answer_can_be_included(uuid),
  public.book_video_can_be_included(uuid,text,uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.can_complete_v2_book(input_project_id uuid, input_actor_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
  select input_actor_id is not null and exists (
    select 1 from public.book_projects p
    join public.book_work_manifests w on w.book_project_id=p.id
    where p.id=input_project_id and p.status='active'
      and p.purchased_edition_v2 in ('standard','premium')
      and p.access_status in ('paid','zero_paid','gifted')
      and w.confirmed_at is null
      and exists (
        select 1 from public.commerce_orders base
        where base.book_project_id=p.id and base.pricing_version='v2'
          and base.includes_base_book and base.status in ('paid','zero_paid')
      )
      and (p.owner_user_id=input_actor_id or public.family_subject(p.id,input_actor_id) or exists (
        select 1 from public.project_supporters ps
        where ps.book_project_id=p.id and ps.supporter_user_id=input_actor_id
          and ps.status='active' and ps.can_build_book
          and (not public.family_managed(p.id) or public.family_production_supporter(p.id,input_actor_id))
      ))
  );
$function$
;

CREATE OR REPLACE FUNCTION public.get_commerce_v2_completion_quote(input_project_id uuid, input_actor_id uuid, input_standard_count integer, input_premium_count integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  p public.book_projects%rowtype;
  standard_product public.commerce_products%rowtype;
  premium_product public.commerce_products%rowtype;
  lines jsonb := '[]'::jsonb;
  subtotal integer;
begin
  if public.can_complete_v2_book(input_project_id,input_actor_id) is distinct from true then
    raise exception 'この作品は完成できません' using errcode='42501';
  end if;
  if input_standard_count is null or input_premium_count is null
    or input_standard_count not between 0 and 30 or input_premium_count not between 0 and 30 then
    raise exception '追加冊子の冊数を確認してください' using errcode='22023';
  end if;
  if input_standard_count + input_premium_count > 0 and
    not public.can_charge_book_completion(input_project_id,input_actor_id) then
    raise exception '追加決済には制作管理者または共同管理者の確認が必要です' using errcode='42501';
  end if;
  select * into p from public.book_projects where id=input_project_id;
  select * into standard_product from public.commerce_products
    where product_code='standard_extra_v2' and is_active;
  select * into premium_product from public.commerce_products
    where product_code='premium_extra_v2' and is_active;
  if (input_standard_count>0 and (standard_product.product_code is null
       or standard_product.currency<>'jpy' or not standard_product.tax_included))
    or (input_premium_count>0 and (premium_product.product_code is null
       or premium_product.currency<>'jpy' or not premium_product.tax_included)) then
    raise exception '販売商品を確認できません' using errcode='P0002';
  end if;
  subtotal:=input_standard_count*coalesce(standard_product.amount_jpy,0)
    + input_premium_count*coalesce(premium_product.amount_jpy,0);
  select coalesce(jsonb_agg(jsonb_build_object(
    'product_code',product_code,'quantity',quantity,
    'unit_amount_jpy',unit_amount_jpy,'line_amount_jpy',quantity*unit_amount_jpy
  ) order by ordinal),'[]'::jsonb) into lines
  from (values
    (1,'standard_extra_v2',input_standard_count,coalesce(standard_product.amount_jpy,0)),
    (2,'premium_extra_v2',input_premium_count,coalesce(premium_product.amount_jpy,0))
  ) item(ordinal,product_code,quantity,unit_amount_jpy) where quantity>0;
  return jsonb_build_object(
    'pricing_version','v2','order_kind','initial_completion',
    'edition',p.purchased_edition_v2,'production_method',p.production_method_v2,
    'standard_extra_count',input_standard_count,'premium_extra_count',input_premium_count,
    'lines',lines,'amount_subtotal',subtotal,'discount_amount',0,
    'amount_total',subtotal,'currency','jpy','tax_included',true
  );
end; $function$
;

CREATE OR REPLACE FUNCTION public.get_commerce_v2_additional_quote(input_project_id uuid, input_purchaser_user_id uuid, input_standard_count integer, input_premium_count integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  project_row public.book_projects%rowtype;
  work_row public.book_work_manifests%rowtype;
  standard_product public.commerce_products%rowtype;
  premium_product public.commerce_products%rowtype;
  lines jsonb;
  subtotal integer;
begin
  if input_purchaser_user_id is null or input_standard_count is null
    or input_premium_count is null or input_standard_count not between 0 and 30
    or input_premium_count not between 0 and 30
    or input_standard_count + input_premium_count = 0 then
    raise exception '追加冊子の冊数を確認してください' using errcode = '22023';
  end if;
  if public.book_completion_supporter_only(input_project_id,input_purchaser_user_id) then
    raise exception '追加決済には制作管理者または共同管理者の確認が必要です' using errcode='42501';
  end if;
  select * into project_row from public.book_projects where id = input_project_id;
  select * into work_row from public.book_work_manifests where book_project_id = input_project_id;
  if project_row.id is null or project_row.purchased_edition_v2 is null
    or project_row.access_status not in ('paid', 'gifted')
    or work_row.confirmed_at is null or work_row.snapshot is null
    or (project_row.owner_user_id is distinct from input_purchaser_user_id
      and not exists (select 1 from public.commerce_orders base
        where base.book_project_id = input_project_id
          and base.purchaser_user_id = input_purchaser_user_id
          and base.includes_base_book and base.pricing_version = 'v2'
          and base.status in ('paid', 'zero_paid'))
      and not public.can_charge_book_completion(input_project_id,input_purchaser_user_id)
      and not (public.family_managed(input_project_id)
        and public.family_supporter(input_project_id, input_purchaser_user_id))) then
    raise exception 'この作品の追加冊子を注文できません' using errcode = '42501';
  end if;
  select * into standard_product from public.commerce_products
    where product_code = 'standard_extra_v2' and is_active = true;
  select * into premium_product from public.commerce_products
    where product_code = 'premium_extra_v2' and is_active = true;
  if (input_standard_count > 0 and (standard_product.product_code is null
      or standard_product.currency <> 'jpy' or standard_product.tax_included is not true))
    or (input_premium_count > 0 and (premium_product.product_code is null
      or premium_product.currency <> 'jpy' or premium_product.tax_included is not true)) then
    raise exception '販売商品を確認できません' using errcode = 'P0002';
  end if;
  subtotal := input_standard_count * coalesce(standard_product.amount_jpy, 0)
    + input_premium_count * coalesce(premium_product.amount_jpy, 0);
  select jsonb_agg(jsonb_build_object('product_code', product_code,
    'quantity', quantity, 'unit_amount_jpy', unit_amount_jpy,
    'line_amount_jpy', quantity * unit_amount_jpy) order by ordinal)
  into lines from (values
    (1, 'standard_extra_v2', input_standard_count, coalesce(standard_product.amount_jpy, 0)),
    (2, 'premium_extra_v2', input_premium_count, coalesce(premium_product.amount_jpy, 0))
  ) item(ordinal, product_code, quantity, unit_amount_jpy) where quantity > 0;
  return jsonb_build_object('pricing_version', 'v2', 'order_kind', 'additional_copies',
    'edition', project_row.purchased_edition_v2,
    'production_method', project_row.production_method_v2,
    'standard_extra_count', input_standard_count,
    'premium_extra_count', input_premium_count,
    'lines', lines, 'amount_subtotal', subtotal, 'discount_amount', 0,
    'amount_total', subtotal, 'currency', 'jpy', 'tax_included', true);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.prepare_book_order_work(input_order_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  o public.commerce_orders%rowtype;
  w public.book_work_manifests%rowtype;
  payload jsonb;
  prepared public.book_order_work_snapshots%rowtype;
begin
  select * into o from public.commerce_orders where id=input_order_id for update;
  if o.id is null or o.order_type <> 'self' or o.book_project_id is null
    or o.status <> 'checkout_pending' then raise exception 'Invalid book checkout'; end if;
  select * into prepared from public.book_order_work_snapshots where order_id=o.id;
  if prepared.order_id is not null then return to_jsonb(prepared); end if;
  select * into w from public.book_work_manifests where book_project_id=o.book_project_id for update;
  if w.id is null or cardinality(w.answer_ids)=0 then raise exception 'Select stories before checkout'; end if;
  -- Reorders reuse the edition that was frozen at completion.
  if w.confirmed_at is null then
  if exists(select 1 from unnest(w.answer_ids) x where not exists(
    select 1 from public.answers a join public.book_projects p on p.id=a.book_project_id
    where a.id=x and a.book_project_id=o.book_project_id and a.subject_person_id=p.subject_person_id
      and public.book_answer_can_be_included(a.id))) then
    raise exception 'Selected stories changed before checkout';
  end if;
  if exists(select 1 from public.video_stories v where v.book_project_id=o.book_project_id
    and public.book_video_can_be_included(v.source_answer_id, v.prompt_kind, v.book_project_id)
    and (v.status='processing' or v.metadata->>'upload_complete'='false')) then
    raise exception 'Finish video uploads before checkout';
  end if;
  end if;
  if w.confirmed_at is not null then
    payload := w.snapshot;
  else
    select jsonb_build_object(
      'project',to_jsonb(p),
      'cover',o.design_snapshot,
      'subject',(select to_jsonb(s) from public.persons s where s.id=p.subject_person_id),
      'answers',(select coalesce(jsonb_agg(to_jsonb(a) order by array_position(w.answer_ids,a.id)),'[]'::jsonb)
        from public.answers a where a.id=any(w.answer_ids)),
      'questions',(select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb)
        from public.user_questions q where q.id in(select a.user_question_id from public.answers a where a.id=any(w.answer_ids))),
      'media',(select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at),'[]'::jsonb)
        from public.media_assets m where m.answer_id=any(w.answer_ids) and m.book_project_id=p.id),
      'videos',(select coalesce(jsonb_agg(to_jsonb(v) order by v.slot_order),'[]'::jsonb)
        from public.video_stories v where v.book_project_id=p.id and v.status in('ready','failed')
          and public.book_video_can_be_included(v.source_answer_id, v.prompt_kind, v.book_project_id))
    ) into payload from public.book_projects p where p.id=o.book_project_id;
  end if;
  if payload is null then raise exception 'Book source is unavailable'; end if;
  insert into public.book_order_work_snapshots(order_id,book_project_id,work_manifest_id,work_revision,snapshot,source_sha256)
  values(o.id,o.book_project_id,w.id,w.revision,payload,encode(extensions.digest(payload::text,'sha256'),'hex'))
  returning * into prepared;
  return to_jsonb(prepared);
end; $function$
;


-- Reuse the existing freeze, idempotency and production queue in one transaction.
-- The supporter sees the result, never the purchaser's shipping address or payment session.
create function public.complete_book_without_additional_payment(
  input_project_id uuid, input_actor_id uuid, input_expected_revision integer,
  input_request_key uuid, input_commerce_mode text
) returns uuid language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  p public.book_projects%rowtype;
  w public.book_work_manifests%rowtype;
  c public.book_cover_settings%rowtype;
  o public.commerce_orders%rowtype;
  quote jsonb;
begin
  select * into p from public.book_projects where id = input_project_id for update;
  if not public.book_completion_supporter_only(input_project_id, input_actor_id) then
    raise exception 'この作品の完成を確定できません' using errcode = '42501';
  end if;
  select * into o from public.commerce_orders
    where request_key_v2 = input_request_key and book_project_id = input_project_id
      and purchaser_user_id = input_actor_id and metadata->>'order_kind' = 'initial_completion';
  if o.status = 'zero_paid' then return o.id; end if;
  if not public.can_complete_v2_book(input_project_id, input_actor_id) then
    raise exception 'この作品の完成を確定できません' using errcode = '42501';
  end if;
  select * into w from public.book_work_manifests where book_project_id = p.id for update;
  if w.revision is distinct from input_expected_revision then
    raise exception '収録内容が変わりました。紙面を確認してください' using errcode = '40001';
  end if;
  select * into c from public.book_cover_settings where book_project_id = p.id for update;
  if c.book_project_id is null
    or c.standard_extra_copy_count is distinct from coalesce(p.ordered_standard_extra_copy_count,0)
    or c.premium_copy_count is distinct from coalesce(p.ordered_premium_copy_count,0)
    or exists (select 1 from (values ('recipient_name'),('postal_code'),('prefecture'),('city'),('line1')) required(field)
      where length(btrim(coalesce(c.shipping_address->>field,''))) not between 1 and 200)
    or exists (select 1 from public.commerce_orders pending where pending.book_project_id = p.id
      and pending.metadata->>'order_kind' = 'initial_completion' and pending.status = 'checkout_pending') then
    raise exception '追加冊子・お届け先・進行中の決済は制作管理者に確認してください' using errcode = '22023';
  end if;
  quote := public.get_commerce_v2_completion_quote(p.id,input_actor_id,0,0);
  o.id := (public.create_commerce_v2_completion_order(p.id,input_actor_id,0,0,
    input_request_key,quote,c.shipping_address,to_jsonb(c)-'updated_at')->'order'->>'id')::uuid;
  perform public.prepare_book_order_work(o.id);
  perform public.finalize_commerce_v2_completion_order(o.id,null,'','','no_payment_required',0,input_commerce_mode);
  return o.id;
end;
$$;
revoke all on function public.complete_book_without_additional_payment(uuid,uuid,integer,uuid,text)
  from public,anon,authenticated;
grant execute on function public.complete_book_without_additional_payment(uuid,uuid,integer,uuid,text)
  to service_role;

CREATE OR REPLACE FUNCTION public.get_book_work(input_project_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare w public.book_work_manifests%rowtype; ids uuid[]; safe_ids uuid[]; result jsonb;
begin
  if public.can_manage_book_cover(input_project_id) is distinct from true
    or public.experience_data_allowed(input_project_id,false) is distinct from true then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  select * into w from public.book_work_manifests where book_project_id=input_project_id;
  if w.id is null then
    select coalesce(array_agg(a.id order by a.sequence_order,a.created_at),'{}') into ids
    from public.answers a left join public.user_questions q on q.id=a.user_question_id
    join public.book_projects p on p.id=a.book_project_id
    where a.book_project_id=input_project_id and a.subject_person_id=p.subject_person_id
      and public.book_answer_can_be_included(a.id)
      and coalesce(q.meta_json->>'onboarding_group','')<>'trial_experience'
      and coalesce(q.meta_json->>'include_in_book_body','true')<>'false';
    return jsonb_build_object('answer_ids',ids,'revision',0,'confirmed_at',null);
  end if;
  if w.confirmed_at is null or public.book_role_is_helper(input_project_id) then
    select coalesce(array_agg(a.id order by array_position(w.answer_ids,a.id)),'{}')
      into safe_ids from public.answers a
      where a.id=any(w.answer_ids) and a.book_project_id=input_project_id
        and public.book_answer_can_be_included(a.id);
    result:=to_jsonb(w)-'snapshot'||jsonb_build_object(
      'answer_ids',safe_ids,'publication',null);
    if w.snapshot is not null then
      result:=result||jsonb_build_object('snapshot',jsonb_build_object(
        'project',w.snapshot->'project','cover',(w.snapshot->'cover')-'shipping_address',
        'subject',w.snapshot->'subject',
        'answers',(select coalesce(jsonb_agg(item),'[]'::jsonb)
          from jsonb_array_elements(coalesce(w.snapshot->'answers','[]'::jsonb)) item
          where item->>'id'=any(select x::text from unnest(safe_ids) x)),
        'questions',(select coalesce(jsonb_agg(item),'[]'::jsonb)
          from jsonb_array_elements(coalesce(w.snapshot->'questions','[]'::jsonb)) item
          where item->>'id' in (select a.user_question_id::text from public.answers a
            where a.id=any(safe_ids))),
        'media',(select coalesce(jsonb_agg(item),'[]'::jsonb)
          from jsonb_array_elements(coalesce(w.snapshot->'media','[]'::jsonb)) item
          where item->>'answer_id'=any(select x::text from unnest(safe_ids) x)),
        'videos',(select coalesce(jsonb_agg(item),'[]'::jsonb)
          from jsonb_array_elements(coalesce(w.snapshot->'videos','[]'::jsonb)) item
          where (item->>'source_answer_id' is null and item->>'prompt_kind' in ('current_self','memory','message','free','custom'))
            or item->>'source_answer_id'=any(select x::text from unnest(safe_ids) x))));
    end if;
    return result;
  end if;
  return to_jsonb(w)||jsonb_build_object('publication',(
    select to_jsonb(p)||jsonb_build_object('items',(
      select jsonb_agg(to_jsonb(i) order by i.item_order)
      from public.voice_publication_items i where i.publication_id=p.id))
    from public.voice_publications p where p.work_manifest_id=w.id));
end;
$function$
;

CREATE OR REPLACE FUNCTION public.save_book_selection(input_project_id uuid, input_answer_ids uuid[], input_expected_revision integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare w public.book_work_manifests%rowtype; person uuid; selected_ids uuid[];
begin
  if public.can_manage_book_cover(input_project_id) is distinct from true then
    raise exception 'Forbidden' using errcode='42501'; end if;
  perform public.assert_experience_processing(input_project_id,auth.uid());
  select subject_person_id into person from public.book_projects
    where id=input_project_id for update;
  insert into public.book_work_manifests(book_project_id) values(input_project_id)
    on conflict do nothing;
  select * into w from public.book_work_manifests
    where book_project_id=input_project_id for update;
  if w.confirmed_at is not null then raise exception 'This work is already confirmed'; end if;
  if w.revision is distinct from input_expected_revision then
    raise exception 'Selection changed; reload before saving'; end if;
  if input_answer_ids is null
    or cardinality(input_answer_ids)<>(select count(distinct x) from unnest(input_answer_ids) x)
    or exists(select 1 from unnest(input_answer_ids) x where not exists (
      select 1 from public.answers a where a.id=x
        and a.book_project_id=input_project_id and a.subject_person_id=person
        and public.book_answer_can_be_included(a.id))) then
    raise exception 'Invalid work selection'; end if;
  selected_ids:=input_answer_ids;
  update public.book_work_manifests set answer_ids=selected_ids,revision=revision+1
    where book_project_id=input_project_id returning * into w;
  if public.book_role_is_helper(input_project_id) then
    return public.get_book_work(input_project_id); end if;
  return to_jsonb(w);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.confirm_book_work(input_project_id uuid, input_expected_revision integer, input_subject_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare w public.book_work_manifests%rowtype; payload jsonb;
begin
  if public.book_role_is_helper(input_project_id)
    or public.can_manage_book_cover(input_project_id) is distinct from true
    or input_subject_confirmed is distinct from true then
    raise exception 'Subject confirmation required' using errcode='42501'; end if;
  perform public.assert_experience_processing(input_project_id,auth.uid());
  perform 1 from public.book_projects where id=input_project_id for update;
  select * into w from public.book_work_manifests
    where book_project_id=input_project_id for update;
  if w.id is null then raise exception 'Save selection first'; end if;
  if w.confirmed_at is not null then return to_jsonb(w); end if;
  if w.revision is distinct from input_expected_revision or cardinality(w.answer_ids)=0 then
    raise exception 'Review the selected stories'; end if;
  if exists(select 1 from unnest(w.answer_ids) x where not exists(
    select 1 from public.answers a join public.book_projects p on p.id=a.book_project_id
    where a.id=x and a.book_project_id=input_project_id
      and a.subject_person_id=p.subject_person_id
      and public.book_answer_can_be_included(a.id))) then
    raise exception 'Selection no longer available'; end if;
  if exists(select 1 from public.video_stories v where v.book_project_id=input_project_id
    and public.book_video_can_be_included(v.source_answer_id,v.prompt_kind,v.book_project_id)
    and (status='processing' or metadata->>'upload_complete'='false')) then
    raise exception 'Finish video uploads first'; end if;
  select jsonb_build_object(
    'project',to_jsonb(p),
    'cover',(select to_jsonb(c) from public.book_cover_settings c where c.book_project_id=p.id),
    'subject',(select to_jsonb(s) from public.persons s where s.id=p.subject_person_id),
    'answers',(select coalesce(jsonb_agg(to_jsonb(a) order by array_position(w.answer_ids,a.id)),'[]'::jsonb)
      from public.answers a where a.id=any(w.answer_ids)),
    'questions',(select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb)
      from public.user_questions q where q.id in
        (select user_question_id from public.answers where id=any(w.answer_ids))),
    'media',(select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at),'[]'::jsonb)
      from public.media_assets m where m.answer_id=any(w.answer_ids) and m.book_project_id=p.id),
    'videos',(select coalesce(jsonb_agg(to_jsonb(v) order by v.slot_order),'[]'::jsonb)
      from public.video_stories v where v.book_project_id=p.id and v.status in('ready','failed')
        and public.book_video_can_be_included(v.source_answer_id,v.prompt_kind,v.book_project_id))
  ) into payload from public.book_projects p where p.id=input_project_id;
  update public.book_work_manifests set snapshot=payload,
    confirmed_at=now(),confirmed_by=auth.uid()
    where id=w.id returning * into w;
  return to_jsonb(w);
end;
$function$
;

commit;

