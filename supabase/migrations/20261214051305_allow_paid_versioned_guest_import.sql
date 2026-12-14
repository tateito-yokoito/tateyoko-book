-- A paid checkout may copy the three existing guest answers before the owner
-- opens the introduction. Ordinary owner writes still need the normal milestones.
do $migration$
declare
  guard text := pg_get_functiondef('public.guard_experience_content_write()'::regprocedure);
  copy text := pg_get_functiondef('public.claim_guest_trial_copy_internal(text,uuid,uuid,jsonb)'::regprocedure);
  guard_anchor constant text := ' select * into c from experience_contracts';
  copy_anchor constant text := ' for item in select * from public.guest_trial_answers';
  restore_anchor constant text := ' update public.guest_trial_sessions set status=''claimed''';
begin
  if strpos(guard,guard_anchor)=0 or strpos(copy,copy_anchor)=0
    or strpos(copy,restore_anchor)=0 or strpos(copy,'declare versioned boolean;')=0
  then raise exception 'Unexpected BOOK guest import definitions'; end if;

  execute replace(guard,guard_anchor,$guard$
 -- Only the service-only paid claim can set this marker. Tie each inserted
 -- answer or attachment to its original guest answer and the same paid BOOK.
 if tg_op='INSERT' and auth.jwt()->>'role'='service_role'
    and coalesce(current_setting('app.versioned_guest_import',true),'') <> ''
    and exists (
      select 1
      from public.guest_trial_sessions g
      join public.guest_trial_answers src on src.session_id=g.id
      join public.user_questions uq on uq.book_project_id=pid
        and uq.question_id=src.question_id and uq.user_id=g.purchase_bound_user_id and uq.is_active
      left join public.answers answer on answer.user_question_id=uq.id
        and answer.book_project_id=pid and answer.user_id=uq.user_id
        and answer.meta_json->>'guest_trial_question_id'=src.question_id
      where g.id::text=current_setting('app.versioned_guest_import',true)
        and g.question_version='koebook_20261214' and g.status='completed'
        and g.purchase_bound_project_id=pid
        and exists (
          select 1 from public.commerce_orders o
          where o.book_project_id=pid and o.purchaser_user_id=g.purchase_bound_user_id
            and o.order_type='self' and o.status in ('paid','zero_paid')
            and o.purchased_at>=g.purchase_bound_at
        )
        and case tg_table_name
          when 'answers' then (to_jsonb(new)->>'user_question_id')::uuid=uq.id
            and (to_jsonb(new)->>'user_id')::uuid=uq.user_id
            and to_jsonb(new)->'meta_json'->>'guest_trial_question_id'=src.question_id
          when 'media_assets' then (to_jsonb(new)->>'answer_id')::uuid=answer.id
            and (to_jsonb(new)->>'user_id')::uuid=uq.user_id
          else false
        end
    )
 then return new; end if;
 select * into c from experience_contracts$guard$);

  copy:=replace(copy,'declare versioned boolean;',
    'declare versioned boolean; declare previous_guest_import text;');
  copy:=replace(copy,copy_anchor,$copy$
 if versioned then
   previous_guest_import:=current_setting('app.versioned_guest_import',true);
   perform set_config('app.versioned_guest_import',trial.id::text,true);
 end if;
 for item in select * from public.guest_trial_answers$copy$);
  execute replace(copy,restore_anchor,$restore$
 if versioned then
   perform set_config('app.versioned_guest_import',coalesce(previous_guest_import,''),true);
 end if;
 update public.guest_trial_sessions set status='claimed'$restore$);
end;
$migration$;
