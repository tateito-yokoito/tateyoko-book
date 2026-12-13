CREATE OR REPLACE FUNCTION family_private.theme_navigation(p uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare b book_projects%rowtype; codes text[]:=array['ty_theme_childhood','ty_theme_youth','ty_theme_likes','ty_theme_living','ty_theme_work','ty_theme_connections','ty_theme_family','ty_theme_turning_points','ty_theme_now_future'];
 i integer; total integer; remaining integer; state jsonb; versioned boolean;
begin
 select * into b from book_projects where id=p;
 if not family_managed(p) or not exists(select 1 from experience_contracts where book_project_id=p
 and main_experience_started_at is not null and refund_confirmed_at is null) then return null;end if;
 if not family_creator(p) and not (family_supporter(p) and exists(select 1 from family_subject_bindings where person_id=b.subject_person_id and progress_enabled)) then return null;end if;
 select exists(select 1 from public.question_sets where id=b.base_question_set_id and code='koebook_20261214') into versioned;
 if versioned then
   codes:=array['ty_20261214_childhood','ty_20261214_youth','ty_20261214_work','ty_20261214_turning_points','ty_20261214_family','ty_20261214_now_future'];
 end if;
 state:=coalesce(b.theme_experience_state,'{}');
 if coalesce(b.onboarding_ritual_step,'')<>'completed' then
   return jsonb_build_object('phase','first_intro','order',1,'code',codes[1]);
 end if;
 if versioned and state->>'pending_transition_phase'='extra' and exists(
   select 1 from public.user_questions q where q.book_project_id=p and q.is_active
     and (state->'extra_question_ids') ? q.id::text and coalesce(q.status,'pending') not in ('answered','skipped')
 ) then return null; end if;
 for i in 1..cardinality(codes) loop
   select count(*),count(*) filter(where coalesce(status,'pending') not in ('answered','skipped')) into total,remaining
   from user_questions where book_project_id=p and is_active and meta_json->>'theme_code'=codes[i]
   and (not versioned or meta_json->>'question_role'='theme_main')
   and coalesce(meta_json->>'onboarding_group','') not in ('trial_experience','starting_conversation','life_outline','starting_motivation');
   if total=0 or remaining>0 then return null;end if;
   if not coalesce(state->'family_acknowledged_themes','[]'::jsonb) @> jsonb_build_array(i) then
     return jsonb_build_object('phase',case when (state->>'pending_transition_order')::integer=i and state->>'pending_transition_phase'='intro' then 'intro' else 'complete' end,'order',i,'code',codes[i]);
   end if;
 end loop;
 return null;
end $function$;

CREATE OR REPLACE FUNCTION public.family_theme_navigate(p uuid, expected jsonb, action text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare b book_projects%rowtype; current_state jsonb; next_state jsonb; receipt jsonb; n integer; last_theme integer;
begin
 if not family_managed(p) or not (family_subject(p) or family_supporter(p)) or not experience_data_allowed(p,true) then raise exception 'Forbidden' using errcode='42501';end if;
 select * into b from book_projects where id=p for update;
 select case when exists(select 1 from public.question_sets
   where id=b.base_question_set_id and code='koebook_20261214') then 6 else 9 end into last_theme;
 current_state:=family_private.theme_navigation(p);
 receipt:=jsonb_build_object('expected',expected,'action',action,'actor',auth.uid());
 if coalesce(b.theme_experience_state,'{}')->'family_navigation_receipt'=receipt then return;end if;
 if current_state is null or expected is distinct from current_state then raise exception 'Navigation changed' using errcode='40001';end if;
 n:=(current_state->>'order')::integer;
 next_state:=coalesce(b.theme_experience_state,'{}');
 if current_state->>'phase'='first_intro' and action='enter' then
   update book_projects set onboarding_ritual_step='completed',onboarding_status='completed' where id=p;
 elsif current_state->>'phase'='complete' and action='next' and n<last_theme then
   next_state:=next_state||jsonb_build_object('pending_transition_order',n,'pending_transition_phase','intro');
 elsif (current_state->>'phase'='intro' and action='enter') or (current_state->>'phase'='complete' and n=last_theme and action='finish') then
   next_state:=next_state||jsonb_build_object('family_acknowledged_themes',coalesce(next_state->'family_acknowledged_themes','[]'::jsonb)||jsonb_build_array(n),'pending_transition_order',null,'pending_transition_phase',null);
 else raise exception 'Invalid navigation';end if;
 update book_projects set theme_experience_state=next_state||jsonb_build_object('family_navigation_receipt',receipt) where id=p;
end $function$;

CREATE OR REPLACE FUNCTION public.family_journey(p uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare w jsonb; c experience_contracts%rowtype; stage text; versioned boolean; queue jsonb;
begin
 w:=family_workspace(p); -- Existing subject/supporter authorization + privacy filtering.
 select * into c from experience_contracts where book_project_id=p
 order by (refund_confirmed_at is null) desc,created_at desc limit 1;
 select b.onboarding_ritual_step, coalesce(s.code='koebook_20261214',false),
      coalesce(b.theme_experience_state->'extra_question_ids','[]'::jsonb)
 into stage,versioned,queue from book_projects b left join question_sets s on s.id=b.base_question_set_id where b.id=p;
 if versioned then w:=w||jsonb_build_object('curriculum_version','koebook_20261214','extra_question_ids',queue); end if;
 w:=w||jsonb_build_object('theme_navigation',family_private.theme_navigation(p)); return w||jsonb_build_object('ritual_step',stage,'access',jsonb_build_object(
 'paid',c.payment_confirmed_at is not null,'production_started_at',c.production_started_at,
 'main_started_at',c.main_experience_started_at,'guarantee_days',c.guarantee_days,
 'guarantee_expires_at',c.guarantee_expires_at,'production_expires_at',c.production_expires_at,
 'can_create',experience_data_allowed(p,true), 'refunded',c.refund_confirmed_at is not null),
 'questions',(select coalesce(jsonb_agg(x.value||jsonb_build_object(
  'book_wording',coalesce(q.custom_question_text,q.question_text_snapshot),'book_wording_adjusted',q.meta_json->'book_wording_adjusted','text',coalesce(q.custom_question_text,q.question_text_snapshot),'group',q.meta_json->>'onboarding_group','theme_code',q.meta_json->>'theme_code','theme_order',q.meta_json->'theme_order',
  'chapter',q.chapter_title_snapshot,'question_id',q.question_id,'status',case when (w->>'progress_enabled')::boolean then q.status else null end,'question_role',q.meta_json->>'question_role','theme_extra_id',q.meta_json->>'theme_extra_id','bookend_kind',q.meta_json->>'bookend_kind','answer_formats',coalesce(q.meta_json->'answer_formats','["audio"]'::jsonb),'video_slot_key',q.meta_json->>'video_slot_key','prompt_hint',q.meta_json->>'prompt_hint','include_in_story_list',coalesce(q.meta_json->'include_in_story_list','true'::jsonb),'skipped',case when (w->>'can_produce')::boolean or (w->>'progress_enabled')::boolean then q.status='skipped' else null end) order by q.sequence_order),'[]'::jsonb)
 from jsonb_array_elements(w->'questions') x(value) join user_questions q on q.id=(x.value->>'id')::uuid));
end $function$;
