begin;
create function public.book_question_preparation_allowed(p uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select auth.uid() is not null and exists(select 1 from public.book_projects b where b.id=p and b.status='active'
   and (family_private.manages_book_answers(p,auth.uid()) or (public.family_managed(p) and public.family_subject(p)))
   and public.experience_data_allowed(p,true) and not public.unpaid_trial_project(p)
   and not exists(select 1 from public.book_work_manifests m where m.book_project_id=p and m.confirmed_at is not null));
$$;
create function public.adjust_book_question(p uuid,q uuid,wording text,expected text)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare item public.user_questions%rowtype;
begin
 if not public.book_question_preparation_allowed(p) then raise exception 'Forbidden' using errcode='42501';end if;
 if nullif(trim(wording),'') is null or length(wording)>1000 then raise exception 'Invalid question';end if;
 select * into strict item from public.user_questions where id=q and book_project_id=p and is_active for update;
 if expected is distinct from coalesce(item.custom_question_text,item.question_text_snapshot) then raise exception 'Question changed' using errcode='40001';end if;
 update public.user_questions set question_text_snapshot=trim(wording),
 custom_question_text=case when custom_question_text is not null then trim(wording) end,
 meta_json=coalesce(meta_json,'{}')||'{"book_wording_adjusted":true}'::jsonb where id=item.id;
end;
$$;
revoke all on function public.book_question_preparation_allowed(uuid),public.adjust_book_question(uuid,uuid,text,text) from public,anon;
grant execute on function public.book_question_preparation_allowed(uuid),public.adjust_book_question(uuid,uuid,text,text) to authenticated;
CREATE OR REPLACE FUNCTION public.family_journey(p uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare w jsonb; c experience_contracts%rowtype; stage text;
begin
 w:=family_workspace(p); -- Existing subject/supporter authorization + privacy filtering.
 select * into c from experience_contracts where book_project_id=p
 order by (refund_confirmed_at is null) desc,created_at desc limit 1;
 select onboarding_ritual_step into stage from book_projects where id=p;
 w:=w||jsonb_build_object('theme_navigation',family_private.theme_navigation(p)); return w||jsonb_build_object('ritual_step',stage,'access',jsonb_build_object(
 'paid',c.payment_confirmed_at is not null,'production_started_at',c.production_started_at,
 'main_started_at',c.main_experience_started_at,'guarantee_days',c.guarantee_days,
 'guarantee_expires_at',c.guarantee_expires_at,'production_expires_at',c.production_expires_at,
 'can_create',experience_data_allowed(p,true), 'refunded',c.refund_confirmed_at is not null),
 'questions',(select coalesce(jsonb_agg(x.value||jsonb_build_object(
  'book_wording',coalesce(q.custom_question_text,q.question_text_snapshot),'book_wording_adjusted',q.meta_json->'book_wording_adjusted','text',coalesce(q.custom_question_text,q.question_text_snapshot),'group',q.meta_json->>'onboarding_group','theme_code',q.meta_json->>'theme_code',
  'chapter',q.chapter_title_snapshot,'question_id',q.question_id,'status',case when (w->>'progress_enabled')::boolean then q.status else null end,'question_role',q.meta_json->>'question_role','theme_extra_id',q.meta_json->>'theme_extra_id','bookend_kind',q.meta_json->>'bookend_kind','answer_formats',coalesce(q.meta_json->'answer_formats','["audio"]'::jsonb),'video_slot_key',q.meta_json->>'video_slot_key','prompt_hint',q.meta_json->>'prompt_hint','include_in_story_list',coalesce(q.meta_json->'include_in_story_list','true'::jsonb),'skipped',case when (w->>'can_produce')::boolean or (w->>'progress_enabled')::boolean then q.status='skipped' else null end) order by q.sequence_order),'[]'::jsonb)
 from jsonb_array_elements(w->'questions') x(value) join user_questions q on q.id=(x.value->>'id')::uuid));
end $function$;
CREATE OR REPLACE FUNCTION public.add_custom_story_question(input_book_project_id uuid, input_question_text text, input_chapter_title text, input_position text DEFAULT 'end'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
 target_project public.book_projects%rowtype;
 target_participant_id uuid;
 new_question_id text := 'CUSTOM_' || replace(gen_random_uuid()::text, '-', '');
 new_user_question_id uuid := gen_random_uuid();
 insert_sequence integer;
 catalog_sequence integer;
begin
 if public.family_managed(input_book_project_id) and not public.book_question_preparation_allowed(input_book_project_id) then raise exception 'Use family workspace' using errcode='42501'; end if;
 select * into target_project
 from public.book_projects bp
 where bp.id = input_book_project_id
 and (bp.owner_user_id=auth.uid() or public.book_question_preparation_allowed(bp.id))
 and bp.status = 'active';

 if target_project.id is null then
 raise exception 'Project owner access is required';
 end if;

 if char_length(btrim(coalesce(input_question_text, ''))) < 4 then
 raise exception 'Question text is too short';
 end if;

 perform pg_advisory_xact_lock(hashtextextended(input_book_project_id::text, 0));
 lock table public.questions in share row exclusive mode;

 select pp.id into target_participant_id
 from public.project_participants pp
 where pp.book_project_id = input_book_project_id
 and pp.role = 'speaker'
 order by pp.created_at asc
 limit 1;

 if input_position = 'next' then
 select coalesce(min(uq.sequence_order), 1) into insert_sequence
 from public.user_questions uq
 where uq.book_project_id = input_book_project_id
 and uq.is_active = true
 and uq.status = 'pending'
 and coalesce(uq.meta_json ->> 'flow_type', '') = 'story';

 -- A two-step shift remains safe even when a project has a unique
 -- sequence constraint: the temporary range cannot collide with live rows.
 update public.user_questions
 set sequence_order = sequence_order + 1000000
 where book_project_id = input_book_project_id
 and sequence_order >= insert_sequence;

 update public.user_questions
 set sequence_order = sequence_order - 999999
 where book_project_id = input_book_project_id
 and sequence_order >= insert_sequence + 1000000;
 else
 select coalesce(max(uq.sequence_order), 0) + 1 into insert_sequence
 from public.user_questions uq
 where uq.book_project_id = input_book_project_id;
 end if;

 -- questions.sequence_order is catalogue-wide, whereas the ordering above
 -- belongs to one user's project. Keep the two sequences independent.
 select coalesce(max(q.sequence_order), 0) + 1 into catalog_sequence
 from public.questions q;

 insert into public.questions (
 id,
 sequence_order,
 chapter,
 content,
 is_active,
 meta_json
 ) values (
 new_question_id,
 catalog_sequence,
 '追加した問い',
 'この作品の追加の質問',
 false,
 jsonb_build_object(
 'product_brand', 'tateito_yokoito',
 'flow_type', 'story',
 'question_role', 'custom_story'
 )
 );

 insert into public.user_questions (
 id,
 user_id,
 book_project_id,
 participant_id,
 question_id,
 sequence_order,
 chapter,
 chapter_title_snapshot,
 chapter_subtitle_snapshot,
 question_text_snapshot,
 custom_question_text,
 status,
 is_active,
 meta_json
 ) values (
 new_user_question_id,
 target_project.owner_user_id,
 target_project.id,
 target_participant_id,
 new_question_id,
 insert_sequence,
 coalesce(nullif(btrim(input_chapter_title), ''), '追加した問い'),
 coalesce(nullif(btrim(input_chapter_title), ''), '追加した問い'),
 'ご自身で追加した問い',
 btrim(input_question_text),
 btrim(input_question_text),
 'pending',
 true,
 jsonb_build_object(
 'flow_type', 'story',
 'question_role', 'custom_story',
 'is_custom', true,
 'prompt_style', 'open',
 'reassurance_text', '思い浮かぶところから、お話しください。',
 'min_duration_seconds', 25,
 'min_transcript_chars', 80
 )
 );

 return new_user_question_id;
end;
$function$;
create or replace function public.book_visible_content_states(p uuid)
returns table(answer_id uuid, locked boolean, included boolean)
language sql stable security definer set search_path=pg_catalog,public as $$
 select a.id, not public.book_answer_can_be_included(a.id),
   public.book_answer_can_be_included(a.id) and case when w.id is not null then a.id=any(w.answer_ids)
     else coalesce(q.meta_json->>'onboarding_group','')<>'trial_experience'
       and coalesce(q.meta_json->>'include_in_book_body','true')<>'false' end
 from public.answers a join public.book_projects b on b.id=a.book_project_id and b.subject_person_id=a.subject_person_id
 left join public.user_questions q on q.id=a.user_question_id
 left join public.book_work_manifests w on w.book_project_id=b.id
 where b.id=p and auth.uid() is not null and public.experience_data_allowed(p,false)
   and public.person_story_linked_answer_readable(a.id) and public.family_ring_answer_readable(a.id)
   and (public.family_answer_visible(a.id) or b.owner_user_id=auth.uid() or family_private.manages_book_answers(p,auth.uid()));
$$;
revoke all on function public.book_visible_content_states(uuid) from public,anon;
grant execute on function public.book_visible_content_states(uuid) to authenticated;
commit;
