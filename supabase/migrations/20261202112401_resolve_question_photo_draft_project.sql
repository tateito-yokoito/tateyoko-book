begin;
CREATE OR REPLACE FUNCTION public.trial_storage_write_allowed(input_bucket text, input_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare pid uuid; aid uuid; segment text := split_part(input_name, '/', 2);
begin
  if input_bucket not in ('audio', 'photos', 'videos') then return true; end if;
  if input_name like 'family/%' or input_name like 'published/%' then return true; end if;
  -- A question-photo draft is addressed by BOOK, before an answer exists.
  if input_bucket='photos' and split_part(input_name,'/',3)='draft' then
    if auth.uid() is null or split_part(input_name,'/',1)<>auth.uid()::text
      or segment !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or split_part(input_name,'/',4) !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.]jpg$'
      or array_length(string_to_array(input_name,'/'),1)<>4 then return false; end if;
    return exists(select 1 from public.user_questions q where q.book_project_id=segment::uuid
      and q.is_active and family_private.can_add_question_photos(q.book_project_id,q.id));
  end if;
  if input_name like 'book-covers/%' and segment ~ '^[0-9a-fA-F-]{36}$' then
    select id into pid from book_projects where id = segment::uuid;
  elsif segment ~ '^[0-9a-fA-F-]{36}$' then
    select id into pid from book_projects where id = segment::uuid;
    if pid is not null and split_part(input_name, '/', 3) ~ '^[0-9a-fA-F-]{36}$' then
      aid := split_part(input_name, '/', 3)::uuid;
    else
      aid := segment::uuid;
      select a.book_project_id into pid from answers a where a.id = aid;
    end if;
  elsif segment = 'introductions' and split_part(input_name, '/', 3) ~ '^[0-9a-fA-F-]{36}$' then
    select i.book_project_id into pid from project_introductions i
      where i.id = split_part(input_name, '/', 3)::uuid;
  end if;
  if pid is null and aid is not null then
    select permit.project_id into pid from trial_audio_upload_permits permit
      where permit.answer_id = aid and permit.actor_id = auth.uid()
        and permit.expires_at > now() limit 1;
  end if;
  if public.unpaid_trial_project(pid) then
    if input_bucket <> 'audio' or aid is null
      or split_part(input_name, '/', 1) is distinct from auth.uid()::text then return false; end if;
    return exists (select 1 from trial_audio_upload_permits permit
      where permit.project_id = pid and permit.answer_id = aid and permit.actor_id = auth.uid()
        and permit.expires_at > now()
        and public.unpaid_trial_question(pid, permit.question_id));
  end if;
  -- An unbound legacy user/answer upload cannot reveal its project. A user
  -- with an unpaid work must present a reservation, even when also recording
  -- for a different paid or supported work.
  if pid is null and split_part(input_name, '/', 1) = auth.uid()::text
    and exists (select 1 from book_projects p where p.owner_user_id = auth.uid()
      and public.unpaid_trial_project(p.id)) then return false; end if;
  return true;
end;
$function$;

-- Keep the question's normal slot when available. Multiple recordings for an
-- older question can occupy it; those answers and their links stay intact.
create function family_private.book_answer_slot(project uuid, actor uuid, preferred integer)
returns integer language plpgsql set search_path=pg_catalog,public as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
 if not exists(select 1 from public.answers where book_project_id=project and user_id=actor and sequence_order=preferred) then return preferred; end if;
 return greatest((select max(sequence_order) from public.answers where book_project_id=project and user_id=actor),
                 (select max(sequence_order) from public.user_questions where book_project_id=project))+1;
end;
$$;
revoke all on function family_private.book_answer_slot(uuid,uuid,integer) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.save_supported_story_text(input_book_project_id uuid, input_user_question_id uuid, input_text text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  actor uuid := auth.uid();
  target_project public.book_projects%rowtype;
  target_question public.user_questions%rowtype;
  existing_answer public.answers%rowtype;
  saved_answer_id uuid;
  family_producer boolean;
begin
  if actor is null or input_book_project_id is null or input_user_question_id is null
    or length(btrim(coalesce(input_text, ''))) = 0 or length(input_text) > 50000 then
    raise exception 'Invalid supported story text' using errcode = '22023';
  end if;

  family_producer := public.family_production_supporter(input_book_project_id, actor);

  select * into target_project from public.book_projects
    where id = input_book_project_id and status = 'active';
  if target_project.id is null
    or not public.experience_data_allowed(input_book_project_id, true)
    or (not family_producer and not exists (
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

  if family_producer and not public.family_question_allowed(target_question.id) then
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
    jsonb_build_object('recorded_with_supporter', true, 'supporter_user_id', actor)
  ) returning id into saved_answer_id;

  update public.user_questions set status = 'answered',
    answered_at = coalesce(answered_at, now()) where id = target_question.id;
  return saved_answer_id;
end;
$function$;
CREATE OR REPLACE FUNCTION public.append_supporter_recording(input_book_project_id uuid, input_user_question_id uuid, input_answer_id uuid, input_transcript_raw text, input_transcript_readable text, input_transcript_essay text, input_selected_style text, input_storage_paths text[], input_duration_seconds numeric DEFAULT 0)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  actor uuid := auth.uid();
  target_project public.book_projects%rowtype;
  target_question public.user_questions%rowtype;
  target_answer public.answers%rowtype;
  audio_path text;
  part_count integer;
  readable text := coalesce(nullif(input_transcript_readable, ''), input_transcript_raw, '');
begin
 if public.family_managed(input_book_project_id) then raise exception 'Use family workspace' using errcode='42501'; end if;
  if actor is null or not exists (
    select 1 from public.project_supporters
    where book_project_id = input_book_project_id and supporter_user_id = actor
      and status = 'active' and can_operate_recording = true
  ) then raise exception 'Supporter recording access is not allowed'; end if;

  select * into target_project from public.book_projects
  where id = input_book_project_id and status = 'active';
  if target_project.id is null then raise exception 'Book project was not found'; end if;

  -- Serialize saves for this question, including a retry following a timeout.
  select * into target_question from public.user_questions
  where id = input_user_question_id and book_project_id = input_book_project_id
    and is_active = true for update;
  if target_question.id is null then raise exception 'Question was not found'; end if;

  if input_answer_id is null or coalesce(cardinality(input_storage_paths), 0) <> 1 then
    raise exception 'Exactly one audio segment is required';
  end if;
  audio_path := input_storage_paths[1];
  if audio_path is null or audio_path not in (
    actor::text || '/' || input_book_project_id::text || '/' || input_answer_id::text || '/part-01.mp4',
    actor::text || '/' || input_book_project_id::text || '/' || input_answer_id::text || '/part-01.aac',
    actor::text || '/' || input_book_project_id::text || '/' || input_answer_id::text || '/part-01.webm',
    actor::text || '/' || input_answer_id::text || '/part-01.mp4',
    actor::text || '/' || input_answer_id::text || '/part-01.aac',
    actor::text || '/' || input_answer_id::text || '/part-01.webm'
  ) then raise exception 'Forbidden audio path'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'audio' and name = audio_path) then
    raise exception 'Uploaded audio was not found';
  end if;
  if input_duration_seconds is null or input_duration_seconds < 0 or input_duration_seconds > 86400 then
    raise exception 'Invalid duration';
  end if;

  select * into target_answer from public.answers
  where book_project_id = input_book_project_id and user_question_id = input_user_question_id
  order by created_at desc limit 1 for update;
  if exists (select 1 from public.media_assets where storage_path = audio_path and asset_type = 'audio') then
    if exists (select 1 from public.media_assets where answer_id = target_answer.id
      and storage_path = audio_path and asset_type = 'audio') then
      return target_answer.id;
    end if;
    raise exception 'Audio segment already belongs to another answer';
  end if;

  if target_answer.id is null then
    insert into public.answers (
      id, user_id, book_project_id, speaker_person_id, subject_person_id,
      user_question_id, question_id, sequence_order, transcript_raw,
      transcript_clean, transcript_readable, transcript_essay, transcript_edited,
      selected_style, ai_mirror, snippet, meta_json
    ) values (
      input_answer_id, target_project.owner_user_id, target_project.id,
      target_project.subject_person_id, target_project.subject_person_id,
      target_question.id, target_question.question_id, family_private.book_answer_slot(target_project.id,target_project.owner_user_id,target_question.sequence_order),
      coalesce(input_transcript_raw, ''), readable, readable, nullif(input_transcript_essay, ''), readable,
      'readable', 'ご家族と残した声が、ひとつの物語になりました', '',
      jsonb_build_object('recorded_with_supporter', true, 'supporter_user_id', actor,
        'duration_seconds', input_duration_seconds)
    ) returning * into target_answer;
  else
    update public.answers set
      transcript_raw = concat_ws(E'\n\n', nullif(transcript_raw, ''), nullif(input_transcript_raw, '')),
      transcript_clean = concat_ws(E'\n\n', nullif(transcript_clean, ''), nullif(readable, '')),
      transcript_readable = concat_ws(E'\n\n', nullif(transcript_readable, ''), nullif(readable, '')),
      transcript_essay = concat_ws(E'\n\n', nullif(transcript_essay, ''), nullif(input_transcript_essay, '')),
      transcript_edited = concat_ws(E'\n\n', coalesce(nullif(transcript_edited, ''), nullif(transcript_readable, '')), nullif(readable, '')),
      selected_style = 'readable',
      meta_json = coalesce(meta_json, '{}'::jsonb) || jsonb_build_object(
        'recorded_with_supporter', true, 'supporter_user_id', actor,
        'duration_seconds', coalesce((meta_json->>'duration_seconds')::numeric, 0) + input_duration_seconds
      )
    where id = target_answer.id;
  end if;

  select count(*) + 1 into part_count from public.media_assets
  where answer_id = target_answer.id and asset_type = 'audio';
  insert into public.media_assets (
    answer_id, user_id, family_id, book_project_id, person_id, asset_type, storage_path, meta_json
  ) values (
    target_answer.id, target_project.owner_user_id, target_project.family_id,
    target_project.id, target_project.subject_person_id, 'audio', audio_path,
    jsonb_build_object('part', part_count, 'total_parts', part_count,
      'recorded_with_supporter', true, 'supporter_user_id', actor,
      'segment_id', input_answer_id, 'duration_seconds', input_duration_seconds)
  );
  update public.media_assets set meta_json = coalesce(meta_json, '{}'::jsonb) || jsonb_build_object('total_parts', part_count)
  where answer_id = target_answer.id and asset_type = 'audio';
  update public.user_questions set status = 'answered', answered_at = coalesce(answered_at, now())
  where id = target_question.id;
  return target_answer.id;
end;
$function$;
CREATE OR REPLACE FUNCTION public.finish_shared_question_photos(p uuid, q uuid, photos uuid[], operation text, payload jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare actor uuid:=auth.uid(); target uuid; question public.user_questions%rowtype;
  project public.book_projects%rowtype;
begin
 if not family_private.can_add_question_photos(p,q) or coalesce(cardinality(photos),0) not between 1 and 3
 then raise exception 'Unavailable' using errcode='42501'; end if;
 select * into question from public.user_questions where id=q and book_project_id=p for update;
 select * into project from public.book_projects where id=p;
 perform 1 from public.book_answer_photo_drafts where id=any(photos) order by id for update;
 if (select count(*) from public.book_answer_photo_drafts d where d.id=any(photos) and d.user_id=actor
   and d.book_project_id=p and d.user_question_id=q and exists(select 1 from storage.objects o where o.bucket_id='photos' and o.name=d.storage_path))<>cardinality(photos)
 then raise exception 'Photo draft unavailable'; end if;
 select answer_id into target from public.book_answer_photo_drafts where id=photos[1];
 if target is not null and not exists(select 1 from public.book_answer_photo_drafts where id=any(photos) and answer_id is distinct from target) then return target; end if;
 if exists(select 1 from public.book_answer_photo_drafts where id=any(photos) and committed_at is not null)
 then raise exception 'Photo draft conflict'; end if;
 if exists(select 1 from public.answers where book_project_id=p and user_question_id=q)
 then raise exception 'Refresh question' using errcode='40001'; end if;
 case operation
 when 'photo' then
   insert into public.answers(user_id,book_project_id,subject_person_id,speaker_person_id,user_question_id,question_id,sequence_order,selected_style,access_override,meta_json)
     values(project.owner_user_id,p,project.subject_person_id,project.subject_person_id,q,question.question_id,family_private.book_answer_slot(p,project.owner_user_id,question.sequence_order),'readable',
       case when public.family_managed(p) then 'private_forever' else 'inherit' end,jsonb_build_object('actor_user_id',actor)) returning id into target;
   update public.user_questions set status='answered',answered_at=coalesce(answered_at,now()) where id=q;
 when 'text' then target:=public.save_supported_story_text(p,q,payload->>'input_text');
 when 'family_voice' then target:=public.family_commit_voice(array(select jsonb_array_elements_text(payload->'uploads')::uuid),q,payload->'draft',null);
 when 'legacy_voice' then target:=public.append_supporter_recording(p,q,(payload->>'input_answer_id')::uuid,
   payload->>'input_transcript_raw',payload->>'input_transcript_readable',payload->>'input_transcript_essay',
   payload->>'input_selected_style',array(select jsonb_array_elements_text(payload->'input_storage_paths')),(payload->>'input_duration_seconds')::numeric);
 else raise exception 'Unknown operation';
 end case;
 if not exists(select 1 from public.answers where id=target and book_project_id=p and user_question_id=q) then raise exception 'Answer unavailable'; end if;
 insert into public.media_assets(answer_id,user_id,family_id,book_project_id,person_id,asset_type,storage_path,meta_json)
 select target,(select a.user_id from public.answers a where a.id=target),project.family_id,p,project.subject_person_id,'photo',d.storage_path,jsonb_build_object('actor_user_id',actor,'part',row_number() over(order by d.sort_order,d.id),'total_parts',cardinality(photos))
 from public.book_answer_photo_drafts d where id=any(photos);
 update public.book_answer_photo_drafts set answer_id=target,committed_at=now() where id=any(photos);
 return target;
end;
$function$;
commit;
