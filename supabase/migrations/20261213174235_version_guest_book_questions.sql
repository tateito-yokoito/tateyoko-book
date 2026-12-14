alter table public.guest_trial_sessions add column question_version text not null default 'childhood_v1'
  check (question_version in ('childhood_v1','koebook_20261214'));
alter table public.guest_trial_answers drop constraint guest_trial_answers_question_id_check,
  add constraint guest_trial_answers_question_id_check check (question_id in ('TY_TRIAL_CHILDHOOD01','TY_TRIAL_CHILDHOOD02','TY_TRIAL_CHILDHOOD03','BOOK_20261214_OPENING_DAILY_JOY','BOOK_20261214_CHILDHOOD_HOME','BOOK_20261214_FAMILY_MEMORIES'));
alter table public.guest_trial_answer_photos drop constraint guest_trial_answer_photos_question_id_check,
  add constraint guest_trial_answer_photos_question_id_check check (question_id in ('TY_TRIAL_CHILDHOOD01','TY_TRIAL_CHILDHOOD02','TY_TRIAL_CHILDHOOD03','BOOK_20261214_OPENING_DAILY_JOY','BOOK_20261214_CHILDHOOD_HOME','BOOK_20261214_FAMILY_MEMORIES'));

CREATE OR REPLACE FUNCTION public.confirm_guest_trial_answer(input_session_id uuid, input_question_id text, input_body text, input_private boolean)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  trial public.guest_trial_sessions%rowtype;
  answer public.guest_trial_answers%rowtype;
  body text := btrim(coalesce(input_body, ''));
begin
  select * into trial from public.guest_trial_sessions
    where id = input_session_id for update;
  if trial.id is null or trial.status <> 'active' or trial.expires_at <= now() then
    raise exception 'Trial is no longer active' using errcode = '55000';
  end if;
  if input_question_id is null or not (input_question_id = any(case when trial.question_version='koebook_20261214' then array['BOOK_20261214_OPENING_DAILY_JOY','BOOK_20261214_CHILDHOOD_HOME','BOOK_20261214_FAMILY_MEMORIES'] else array['TY_TRIAL_CHILDHOOD01','TY_TRIAL_CHILDHOOD02','TY_TRIAL_CHILDHOOD03'] end))
    or input_private is null or length(body) > 15000 then
    raise exception 'Invalid answer' using errcode = '22023';
  end if;
  select * into answer from public.guest_trial_answers
    where session_id = trial.id and question_id = input_question_id for update;
  if body = '' and not exists (
    select 1 from public.guest_trial_answer_photos
    where session_id = trial.id and question_id = input_question_id
  ) then raise exception 'An answer or photo is required' using errcode = '22023'; end if;
  if answer.session_id is not null then
    update public.guest_trial_answers set transcript = body, private_requested = input_private,
      transcription_state = 'complete', photo_only = body = '' and audio_path is null
      where session_id = trial.id and question_id = input_question_id;
  else
    insert into public.guest_trial_answers(session_id, question_id, transcript,
      private_requested, transcription_state, photo_only)
    values (trial.id, input_question_id, body, input_private, 'complete', body = '');
  end if;
  return body;
end;
$function$;

CREATE OR REPLACE FUNCTION public.claim_guest_trial_copy_internal(input_token_hash text, input_user_id uuid, input_project_id uuid, input_audio_paths jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'storage', 'pg_temp'
AS $function$
declare trial public.guest_trial_sessions%rowtype;
declare project public.book_projects%rowtype;
declare item public.guest_trial_answers%rowtype;
declare target public.user_questions%rowtype;
declare guest_question public.user_questions%rowtype;
declare answer_id uuid;
declare audio_path text;
declare photo record;
declare photo_path text;
declare linked_story_id uuid;
declare keep_in_trial boolean;
declare versioned boolean;

declare n integer := 0;
declare next_seq integer;
declare copied integer := 0;
begin
 if input_token_hash !~ '^[a-f0-9]{64}$' or input_user_id is null
   or input_project_id is null or jsonb_typeof(input_audio_paths) is distinct from 'object'
 then raise exception 'Invalid claim' using errcode='22023'; end if;
 select * into trial from public.guest_trial_sessions
   where token_hash=input_token_hash for update;
 if trial.id is null or trial.origin_kind <> 'self'
 then raise exception 'Trial not found' using errcode='42501'; end if;
 if trial.status='claimed' then
   if trial.claimed_user_id is distinct from input_user_id
     or trial.claimed_project_id is distinct from input_project_id
   then raise exception 'Trial belongs to another account' using errcode='42501'; end if;
   return jsonb_build_object('status','claimed','project_id',input_project_id,'count',3);
 end if;
 if trial.status <> 'completed' or trial.expires_at <= now()
 then raise exception 'Trial is not complete or has expired' using errcode='55000'; end if;
 select * into project from public.book_projects where id=input_project_id for update;
 if project.id is null or project.owner_user_id is distinct from input_user_id
   or project.status <> 'active' or project.project_type <> 'koebook'
   or project.subject_person_id is null
   or not exists(select 1 from public.user_person_links l where l.user_id=input_user_id
     and l.person_id=project.subject_person_id and l.role='self')
 then raise exception 'Not an owned story' using errcode='42501'; end if;
 versioned := trial.question_version='koebook_20261214';
 if versioned and not exists(select 1 from public.question_sets where id=project.base_question_set_id and code=trial.question_version)
 then raise exception 'Incompatible question set'; end if;
 select exists(select 1 from public.experience_contracts c where c.book_project_id=project.id
   and c.payment_confirmed_at is not null and c.refund_confirmed_at is null
   and (c.main_experience_started_at is null or to_jsonb(c)->>'trial_carry_decision'='do_not_carry'))
   into keep_in_trial;
 if (select count(*) from public.guest_trial_answers a where a.session_id=trial.id
   and a.transcription_state='complete' and (length(btrim(a.transcript))>0 or a.photo_only)
   and a.question_id = any(case when trial.question_version='koebook_20261214' then array['BOOK_20261214_OPENING_DAILY_JOY','BOOK_20261214_CHILDHOOD_HOME','BOOK_20261214_FAMILY_MEMORIES'] else array['TY_TRIAL_CHILDHOOD01','TY_TRIAL_CHILDHOOD02','TY_TRIAL_CHILDHOOD03'] end)) <> 3
 then raise exception 'Three completed answers required' using errcode='22023'; end if;

 select greatest(
   coalesce((select max(q.sequence_order) from public.user_questions q
     where q.book_project_id=project.id),0),
   coalesce((select max(a.sequence_order) from public.answers a
     where a.user_id=input_user_id),0)
 )+1 into next_seq;
 for item in select * from public.guest_trial_answers where session_id=trial.id
   order by question_id loop
   n := n+1;
   select * into target from public.user_questions q
     where (versioned or not keep_in_trial) and q.book_project_id=project.id and q.user_id=input_user_id and q.is_active
       and q.question_id=case when versioned then item.question_id else case item.question_id
         when 'TY_TRIAL_CHILDHOOD01' then 'TY_Q01'
         when 'TY_TRIAL_CHILDHOOD02' then 'TY_BOOK_CHILDHOOD_PEOPLE'
         when 'TY_TRIAL_CHILDHOOD03' then 'TY_Q02' end end
       and not exists(select 1 from public.answers a where a.book_project_id=project.id
         and (a.user_question_id=q.id or a.sequence_order=q.sequence_order));
   if versioned and target.id is null then raise exception 'A target question is unavailable or already answered'; end if;
   if target.id is null then
     select * into guest_question from public.user_questions q
       where q.book_project_id=project.id and q.user_id=input_user_id
         and q.question_id=item.question_id;
     if guest_question.id is null then
       insert into public.user_questions(user_id,book_project_id,question_id,sequence_order,
         chapter,chapter_title_snapshot,question_text_snapshot,status,is_active,meta_json)
       select input_user_id,project.id,q.id,next_seq,'幼い頃','幼い頃',q.content,
         'pending',true,q.meta_json
       from public.questions q where q.id=item.question_id
       returning * into guest_question;
       if guest_question.id is null then raise exception 'Question missing'; end if;
       next_seq := next_seq+1;
     end if;
     -- Keep both stories if the main BOOK question was already answered.
     update public.user_questions set chapter='幼い頃',chapter_title_snapshot='幼い頃',is_active=true,
       meta_json=case when keep_in_trial then meta_json
         else (coalesce(meta_json,'{}') - 'onboarding_group' - 'flow_phase') ||
         '{"flow_type":"story","question_role":"custom_story","theme_code":"ty_theme_childhood","theme_order":1,"include_in_story_list":true,"include_in_book_body":true}'::jsonb end
       where id=guest_question.id;
     target := guest_question;
   end if;
   if exists(select 1 from public.answers a where a.user_id=input_user_id
     and a.book_project_id=project.id and a.sequence_order=target.sequence_order)
   then raise exception 'An answer already occupies the target question' using errcode='23505'; end if;

   audio_path:=nullif(input_audio_paths->>item.question_id,'');
   if item.audio_path is not null then
     if audio_path is null or audio_path !~ ('^' || input_user_id::text || '/' ||
       project.id::text || '/guest-trial/' || item.question_id || '\.(m4a|aac|webm|ogg|mp3)$')
       or not exists(select 1 from storage.objects o where o.bucket_id='audio' and o.name=audio_path)
     then raise exception 'Copied audio is missing' using errcode='22023'; end if;
   elsif audio_path is not null then
     raise exception 'Unexpected audio' using errcode='22023';
   end if;

   insert into public.answers(user_id,book_project_id,speaker_person_id,subject_person_id,
     user_question_id,question_id,sequence_order,transcript_raw,transcript_clean,
     transcript_readable,transcript_edited,selected_style,meta_json,created_at,access_override,answer_personal_only)
   values(input_user_id,project.id,project.subject_person_id,project.subject_person_id,
     target.id,target.question_id,target.sequence_order,item.transcript,item.transcript,
     item.transcript,item.transcript,'readable',jsonb_build_object(
       'story_origin','question','user_question_id',target.id,
       'guest_trial_question_id',item.question_id,'guest_trial_version',trial.question_version),item.saved_at,
       case when item.private_requested then 'private_forever' else 'inherit' end,item.private_requested)
   returning id into answer_id;
   if audio_path is not null then
     insert into public.media_assets(answer_id,user_id,family_id,book_project_id,
       person_id,asset_type,storage_path,meta_json)
     values(answer_id,input_user_id,project.family_id,project.id,
       project.subject_person_id,'audio',audio_path,'{}'::jsonb);
     copied:=copied+1;
   end if;
   select story_id into linked_story_id from public.guest_trial_ring_links
     where session_id=trial.id and question_id=item.question_id;
   for photo in select id, storage_path from public.guest_trial_answer_photos
     where session_id=trial.id and question_id=item.question_id order by created_at, id loop
     photo_path := input_user_id::text ||
       case when linked_story_id is null then '/guest-trial-photo/'
         else '/' || linked_story_id::text || '/guest-trial-' end ||
       regexp_replace(photo.storage_path, '^.*/', '');
     if not exists (select 1 from storage.objects where bucket_id='photos' and name=photo_path)
     then raise exception 'Copied photo is missing' using errcode='22023'; end if;
     insert into public.media_assets(answer_id,user_id,family_id,book_project_id,person_id,asset_type,
       storage_path,meta_json)
     values(answer_id,input_user_id,project.family_id,project.id,project.subject_person_id,'photo',
       photo_path,'{}'::jsonb);
   end loop;
   update public.user_questions set status='answered',answered_at=item.saved_at
     where id=target.id;
 end loop;
 if n<>3 then raise exception 'Three answers required'; end if;
 update public.guest_trial_sessions set status='claimed',claimed_user_id=input_user_id,
   claimed_project_id=project.id,last_used_at=now() where id=trial.id;
 return jsonb_build_object('status','claimed','project_id',project.id,
   'count',n,'audio_count',copied);
end;
$function$;


CREATE OR REPLACE FUNCTION public.change_guest_trial_answer_photo(input_session_id uuid, input_question_id text, input_photo_id uuid, input_storage_path text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'storage'
AS $function$
declare
  trial public.guest_trial_sessions%rowtype;
  path text;
begin
  if input_photo_id is null then
    raise exception 'Invalid photo' using errcode = '22023';
  end if;
  select * into trial from public.guest_trial_sessions
    where id = input_session_id for update;
  if trial.id is null or trial.status <> 'active' or trial.expires_at <= now() then
    raise exception 'Trial is no longer active' using errcode = '55000';
  end if;
  if input_question_id is null or not (input_question_id = any(
    case when trial.question_version='koebook_20261214'
      then array['BOOK_20261214_OPENING_DAILY_JOY','BOOK_20261214_CHILDHOOD_HOME','BOOK_20261214_FAMILY_MEMORIES']
      else array['TY_TRIAL_CHILDHOOD01','TY_TRIAL_CHILDHOOD02','TY_TRIAL_CHILDHOOD03'] end
  )) then raise exception 'Invalid photo' using errcode='22023'; end if;
  if input_storage_path is null then
    -- Removing the only photo would invalidate a previously confirmed
    -- photo-only answer, so return it to the pending state.
    delete from public.guest_trial_answer_photos
      where session_id = trial.id and question_id = input_question_id and id = input_photo_id
      returning storage_path into path;
    if path is not null and not exists(
      select 1 from public.guest_trial_answer_photos
      where session_id = trial.id and question_id = input_question_id
    ) then
      delete from public.guest_trial_answers
        where session_id = trial.id and question_id = input_question_id
          and coalesce(btrim(transcript), '') = '' and audio_path is null;
    end if;
    return path;
  end if;
  if input_storage_path !~ ('^' || trial.id::text || '/' || input_question_id ||
       '/' || input_photo_id::text || '\.(jpg|png|webp)$')
    or not exists(select 1 from storage.objects where bucket_id = 'guest-trial-photos'
      and name = input_storage_path) then
    raise exception 'Photo is missing' using errcode = '22023';
  end if;
  select storage_path into path from public.guest_trial_answer_photos
    where session_id = trial.id and question_id = input_question_id and id = input_photo_id;
  if path = input_storage_path then return path; end if;
  if (select count(*) from public.guest_trial_answer_photos
      where session_id = trial.id and question_id = input_question_id) >= 3 then
    raise exception 'Too many photos' using errcode = '22023';
  end if;
  insert into public.guest_trial_answer_photos(session_id, question_id, id, storage_path)
    values (trial.id, input_question_id, input_photo_id, input_storage_path);
  return input_storage_path;
end;
$function$;
