begin;

-- The existing responsible-role predicate is also required for zero-yen completion.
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
      and public.can_charge_book_completion(p.id,input_actor_id)
  );
$function$;

CREATE OR REPLACE FUNCTION public.complete_book_without_additional_payment(input_project_id uuid, input_actor_id uuid, input_expected_revision integer, input_request_key uuid, input_commerce_mode text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  p public.book_projects%rowtype;
  w public.book_work_manifests%rowtype;
  c public.book_cover_settings%rowtype;
  o public.commerce_orders%rowtype;
  quote jsonb;
begin
  select * into p from public.book_projects where id = input_project_id for update;
  if public.can_charge_book_completion(input_project_id, input_actor_id) is distinct from true then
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
$function$;

CREATE OR REPLACE FUNCTION public.confirm_book_work(input_project_id uuid, input_expected_revision integer, input_subject_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare w public.book_work_manifests%rowtype; payload jsonb;
begin
  if public.book_role_is_helper(input_project_id)
    or (public.can_charge_book_completion(input_project_id,auth.uid()) is distinct from true
      and public.is_tateyoko_admin() is distinct from true)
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
$function$;

CREATE OR REPLACE FUNCTION public.get_supported_book_purchase_context(input_book_project_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  target_project public.book_projects%rowtype;
begin
  if auth.uid() is null
    or public.can_manage_book_cover(input_book_project_id) is distinct from true
    or public.experience_data_allowed(input_book_project_id, false) is distinct from true then
    raise exception 'この作品のBOOKを開けません' using errcode = '42501';
  end if;

  select * into target_project from public.book_projects
  where id = input_book_project_id and status = 'active';
  if not found then
    raise exception '作品が見つかりません' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'purchased_edition_v2', to_jsonb(target_project)->>'purchased_edition_v2',
    'production_method_v2', to_jsonb(target_project)->>'production_method_v2',
    'access_status', target_project.access_status,
    'ordered_standard_extra_copy_count', target_project.ordered_standard_extra_copy_count,
    'ordered_premium_copy_count', target_project.ordered_premium_copy_count,
    'gift_package_purchased', target_project.gift_package_purchased,
    'may_pay_for_book', public.can_charge_book_completion(input_book_project_id,auth.uid()),
    'can_finalize_book', public.can_charge_book_completion(input_book_project_id,auth.uid())
  );
end;
$function$;

commit;
