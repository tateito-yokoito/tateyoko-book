begin;

CREATE OR REPLACE FUNCTION public.save_supported_story_text(input_book_project_id uuid, input_user_question_id uuid, input_text text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
declare
  actor uuid := auth.uid();
  target_project public.book_projects%rowtype;
  target_question public.user_questions%rowtype;
  existing_answer public.answers%rowtype;
  saved_answer_id uuid;
  family_producer boolean;
  subject_owner boolean;
begin
  if actor is null or input_book_project_id is null or input_user_question_id is null
    or length(btrim(coalesce(input_text, ''))) = 0 or length(input_text) > 50000 then
    raise exception 'Invalid supported story text' using errcode = '22023';
  end if;

  family_producer := public.family_production_supporter(input_book_project_id, actor);

  select * into target_project from public.book_projects
    where id = input_book_project_id and status = 'active';
  -- An owner who is also the confirmed subject writes on their own behalf.
  subject_owner := target_project.owner_user_id is not distinct from actor
    and target_project.access_status in ('paid', 'gifted', 'legacy')
    and public.family_subject(input_book_project_id, actor)
    and not public.book_role_is_helper(input_book_project_id, actor);
  if target_project.id is null
    or not public.experience_data_allowed(input_book_project_id, true)
    or (subject_owner is not true and not family_producer and not exists (
      select 1 from public.project_supporters ps
      where ps.book_project_id = input_book_project_id
        and ps.supporter_user_id = actor and ps.status = 'active'
        and ps.can_edit_book_text = true
        and ps.meta_json ->> 'support_role' in ('facilitator', 'co_manager')
    )) then
    raise exception 'Supported story access is not allowed' using errcode = '42501';
  end if;

  select * into target_question from public.user_questions
    where id = input_user_question_id and book_project_id = input_book_project_id
      and is_active = true for update;
  if target_question.id is null then
    raise exception 'Question was not found' using errcode = '22023';
  end if;

  if (subject_owner or family_producer) and not public.family_question_allowed(target_question.id) then
    raise exception 'Question requires production access' using errcode = '42501';
  end if;

  select * into existing_answer from public.answers
    where book_project_id = input_book_project_id
      and user_question_id = input_user_question_id
    order by created_at desc limit 1;
  if existing_answer.id is not null then
    if existing_answer.transcript_edited = btrim(input_text) then
      return existing_answer.id;
    end if;
    raise exception 'This question has already been answered' using errcode = '23505';
  end if;

  insert into public.answers (
    user_id, book_project_id, speaker_person_id, subject_person_id,
    user_question_id, question_id, sequence_order, transcript_raw,
    transcript_clean, transcript_readable, transcript_edited, selected_style,
    meta_json
  ) values (
    target_project.owner_user_id, input_book_project_id,
    target_project.subject_person_id, target_project.subject_person_id,
    target_question.id, target_question.question_id, family_private.book_answer_slot(target_project.id,target_project.owner_user_id,target_question.sequence_order),
    btrim(input_text), btrim(input_text), btrim(input_text), btrim(input_text),
    'readable',
    case when subject_owner then '{}'::jsonb
      else jsonb_build_object('recorded_with_supporter', true, 'supporter_user_id', actor) end
  ) returning id into saved_answer_id;

  update public.user_questions set status = 'answered',
    answered_at = coalesce(answered_at, now()) where id = target_question.id;
  return saved_answer_id;
end;
$function$;

revoke all on function public.save_supported_story_text(uuid,uuid,text) from public, anon;
grant execute on function public.save_supported_story_text(uuid,uuid,text) to authenticated;

commit;
