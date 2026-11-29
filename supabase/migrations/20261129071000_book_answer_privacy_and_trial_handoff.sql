-- Distinguish explicit "only me" from legacy private defaults used for a
-- protected, temporarily carried trial.
alter table public.answers add column answer_personal_only boolean not null default false;

create function public.can_choose_book_answer_privacy(input_project_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public, auth as $$
  select auth.uid() is not null and exists (
    select 1 from public.book_projects p
    where p.id = input_project_id and p.status = 'active'
      and p.access_status in ('paid', 'gifted', 'legacy')
      and public.family_ring_is_self(p.subject_person_id)
      and not exists (select 1 from public.book_work_manifests w
        where w.book_project_id = p.id and w.confirmed_at is not null)
  );
$$;
revoke all on function public.can_choose_book_answer_privacy(uuid) from public, anon;
grant execute on function public.can_choose_book_answer_privacy(uuid) to authenticated;

create function public.save_owned_answer_with_privacy(
  input_operation text, input_parameters jsonb, input_private boolean
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth as $$
declare
  source record;
  project_id uuid;
  target_answer_id uuid;
  result jsonb;
begin
  if auth.uid() is null or input_private is null or jsonb_typeof(input_parameters) is distinct from 'object' then
    raise exception 'Invalid answer request' using errcode = '22023';
  end if;
  select * into source from jsonb_to_record(input_parameters) as args(
    input_project_id uuid, input_sequence_order integer, input_device_id uuid,
    input_generation bigint, input_edit_number bigint, input_base_text_revision bigint,
    input_body text, input_reason text, input_photo_ids uuid[],
    input_attempt_id uuid, input_transcript_raw text, input_transcript_clean text,
    input_transcript_readable text, input_transcript_essay text, input_selected_style text,
    input_segment_transcripts text[], input_allow_rewrite boolean,
    input_carry_body text, input_carry_device_id uuid, input_carry_generation bigint,
    input_carry_edit_number bigint
  );
  if input_operation in ('text', 'photos') then
    project_id := source.input_project_id;
  elsif input_operation in ('recording', 'recording_with_photos') then
    select book_project_id into project_id from public.answer_recording_attempts
      where id = source.input_attempt_id and user_id = auth.uid() and mode = 'initial';
  else
    raise exception 'Invalid answer operation' using errcode = '22023';
  end if;
  perform 1 from public.book_projects where id = project_id for update;
  if not public.can_choose_book_answer_privacy(project_id) then
    raise exception 'Only the person can choose privacy' using errcode = '42501';
  end if;

  case input_operation
    when 'text' then
      result := public.save_answer_text(project_id, source.input_sequence_order,
        source.input_device_id, source.input_generation, source.input_edit_number,
        source.input_base_text_revision, source.input_body, coalesce(source.input_reason, 'edit'));
    when 'photos' then
      result := public.complete_book_answer_with_photos(project_id, source.input_sequence_order,
        source.input_photo_ids, source.input_body, source.input_device_id, source.input_generation,
        source.input_edit_number, source.input_base_text_revision, coalesce(source.input_reason, 'initial'));
    when 'recording' then
      result := public.commit_answer_recording_with_segments(source.input_attempt_id,
        source.input_base_text_revision, source.input_body, source.input_transcript_raw,
        source.input_transcript_clean, source.input_transcript_readable, source.input_transcript_essay,
        source.input_selected_style, source.input_segment_transcripts, source.input_allow_rewrite);
    when 'recording_with_photos' then
      result := public.complete_book_recording_with_photos(source.input_attempt_id,
        source.input_base_text_revision, source.input_body, source.input_transcript_raw,
        source.input_transcript_clean, source.input_transcript_readable, source.input_transcript_essay,
        source.input_selected_style, source.input_segment_transcripts, source.input_allow_rewrite,
        source.input_photo_ids, source.input_carry_body, source.input_carry_device_id,
        source.input_carry_generation, source.input_carry_edit_number);
  end case;
  if result->>'status' is distinct from 'saved' then return result; end if;

  target_answer_id := (result->>'answer_id')::uuid;
  if target_answer_id is null then
    select id into target_answer_id from public.answers a where a.book_project_id = project_id
      and a.user_id = auth.uid() and a.sequence_order = source.input_sequence_order;
  end if;
  update public.answers a
    set answer_personal_only = input_private,
        access_override = case when input_private then 'private_forever'
          when a.answer_personal_only then 'inherit' else a.access_override end
    where a.id = target_answer_id and a.book_project_id = project_id
      and public.family_ring_is_self(a.subject_person_id);
  if not found then raise exception 'Answer privacy could not be saved' using errcode = '42501'; end if;
  update public.family_free_stories s
    set visibility = case when input_private then 'private' else s.visibility end
    from public.person_story_book_links l
    where l.story_id = s.id and l.answer_id = target_answer_id and s.visibility <> 'private';
  return result;
end;
$$;
revoke all on function public.save_owned_answer_with_privacy(text, jsonb, boolean) from public, anon;
grant execute on function public.save_owned_answer_with_privacy(text, jsonb, boolean) to authenticated;

create function public.guard_personal_answer_book_selection()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public as $$
begin
  if (tg_op = 'INSERT' or old.confirmed_at is null) and exists (
    select 1 from public.answers a where a.book_project_id = new.book_project_id
      and a.id = any(new.answer_ids) and a.answer_personal_only
  ) then
    raise exception 'Personal answers cannot be included in BOOK' using errcode = '42501';
  end if;
  if (tg_op = 'INSERT' or old.confirmed_at is null) and new.confirmed_at is not null and exists (
    select 1 from public.answers a where a.book_project_id = new.book_project_id
      and a.answer_personal_only and (
        exists (select 1 from jsonb_array_elements(coalesce(new.snapshot->'answers', '[]'::jsonb)) item
          where item->>'id' = a.id::text) or
        exists (select 1 from jsonb_array_elements(coalesce(new.snapshot->'media', '[]'::jsonb)) item
          where item->>'answer_id' = a.id::text)
      )
  ) then
    raise exception 'Personal answers cannot be copied to a BOOK snapshot' using errcode = '42501';
  end if;
  if (tg_op = 'INSERT' or old.confirmed_at is null) and new.confirmed_at is not null
    and jsonb_typeof(new.snapshot->'videos') = 'array' then
    new.snapshot := jsonb_set(new.snapshot, '{videos}', (
      select coalesce(jsonb_agg(v.item order by v.position), '[]'::jsonb)
      from jsonb_array_elements(new.snapshot->'videos') with ordinality v(item, position)
      where not exists (select 1 from public.answers a
        where a.book_project_id = new.book_project_id and a.id::text = v.item->>'source_answer_id'
          and a.answer_personal_only)
    ));
  end if;
  return new;
end;
$$;
revoke all on function public.guard_personal_answer_book_selection() from public, anon, authenticated;
create trigger guard_personal_answer_book_selection
before insert or update of answer_ids, confirmed_at, snapshot on public.book_work_manifests
for each row execute function public.guard_personal_answer_book_selection();

create function public.prune_personal_answer_book_selection()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public as $$
begin
  if new.answer_personal_only and not old.answer_personal_only then
    update public.book_work_manifests w set
      answer_ids = array_remove(w.answer_ids, new.id), revision = w.revision + 1
      where w.book_project_id = new.book_project_id and w.confirmed_at is null
        and new.id = any(w.answer_ids);
  end if;
  return new;
end;
$$;
revoke all on function public.prune_personal_answer_book_selection() from public, anon, authenticated;
create trigger prune_personal_answer_book_selection
after update on public.answers for each row
when (new.answer_personal_only and not old.answer_personal_only)
execute function public.prune_personal_answer_book_selection();

-- Preserve existing grant and conflict rules while recognizing photo-only
-- trial answers in both existing handoff paths.
create or replace function public.save_guest_trial_to_ring_internal(
  input_token_hash text, input_person_id uuid, input_through_slot smallint
) returns jsonb language plpgsql security definer
set search_path=public,auth,pg_temp as $$
declare
  actor uuid := auth.uid();
  trial public.guest_trial_sessions%rowtype;
  bound public.guest_trial_ring_claims%rowtype;
  item public.guest_trial_answers%rowtype;
  linked public.guest_trial_ring_links%rowtype;
  story public.family_free_stories%rowtype;
  slot_no smallint;
  family_uuid uuid;
  result jsonb := '[]'::jsonb;
begin
  if actor is null or not public.family_place_access_allowed()
    or input_token_hash !~ '^[a-f0-9]{64}$'
    or input_person_id is null or input_through_slot not between 1 and 3 then
    raise exception 'Invalid trial save' using errcode='42501';
  end if;
  select * into trial from public.guest_trial_sessions
    where token_hash=input_token_hash for update;
  if trial.id is null or trial.origin_kind <> 'self'
    or trial.expires_at <= now()
    or trial.status not in ('active','completed','claimed')
    or (trial.status='claimed' and trial.claimed_user_id is distinct from actor) then
    raise exception 'Trial unavailable' using errcode='42501';
  end if;
  select p.family_id into family_uuid from public.persons p
    join public.families f on f.id=p.family_id
    join public.user_person_links l on l.person_id=p.id
    where p.id=input_person_id and f.owner_user_id=actor
      and l.user_id=actor and l.role='self';
  if family_uuid is null then
    raise exception 'This person is not your self profile' using errcode='42501';
  end if;
  select * into bound from public.guest_trial_ring_claims
    where session_id=trial.id for update;
  if bound.session_id is not null and
    (bound.user_id<>actor or bound.person_id<>input_person_id) then
    raise exception 'Trial already belongs to another person' using errcode='42501';
  end if;
  if bound.session_id is null then
    insert into public.guest_trial_ring_claims(session_id,user_id,person_id)
      values(trial.id,actor,input_person_id);
  end if;
  for slot_no in 1..input_through_slot loop
    select * into item from public.guest_trial_answers a
      where a.session_id=trial.id
        and a.question_id='TY_TRIAL_CHILDHOOD0' || slot_no::text
        and a.transcription_state='complete'
        and (length(btrim(a.transcript))>0 or a.photo_only);
    if item.session_id is null then continue; end if;
    select * into linked from public.guest_trial_ring_links l
      where l.session_id=trial.id and l.question_id=item.question_id for update;
    if linked.story_id is null then
      select * into story from public.family_free_stories s
        where s.person_id=input_person_id and s.question_slot=slot_no for update;
      if story.id is not null and
        (length(btrim(story.body))>0 or exists(select 1 from public.family_free_story_media m
          where m.story_id=story.id)) then
        raise exception 'This question already has a saved story' using errcode='23505';
      end if;
      if story.id is null then
        insert into public.family_free_stories(family_id,person_id,question_slot,
          question_key,question_text,body,transcript_raw,transcript_readable,
          transcript_essay,visibility,created_by)
        values(family_uuid,input_person_id,slot_no,item.question_id,
          case slot_no
            when 1 then '幼い頃、どんなところに住んでいましたか？'
            when 2 then 'その頃、よく一緒にいた人を一人思い浮かべてください。どんな人でしたか？'
            else 'その頃、どんな遊びが好きでしたか？' end,
          item.transcript,item.transcript,item.transcript,item.transcript,'private',actor)
        returning * into story;
      else
        update public.family_free_stories set body=item.transcript,
          transcript_raw=item.transcript,transcript_readable=item.transcript,
          transcript_essay=item.transcript,revision=revision+1,updated_at=now()
          where id=story.id returning * into story;
      end if;
      insert into public.guest_trial_ring_links(session_id,question_id,story_id,last_transcript)
        values(trial.id,item.question_id,story.id,item.transcript);
    else
      select * into story from public.family_free_stories
        where id=linked.story_id for update;
      if story.id is null or story.person_id<>input_person_id then
        raise exception 'Saved story is unavailable' using errcode='42501';
      end if;
      if story.body is distinct from item.transcript then
        if story.body is distinct from linked.last_transcript then
          raise exception 'The saved story was edited elsewhere' using errcode='23505';
        end if;
        update public.family_free_stories set body=item.transcript,
          transcript_raw=item.transcript,transcript_readable=item.transcript,
          transcript_essay=item.transcript,revision=revision+1,updated_at=now()
          where id=story.id returning * into story;
        update public.guest_trial_ring_links set last_transcript=item.transcript
          where session_id=trial.id and question_id=item.question_id;
      end if;
    end if;
    result:=result || jsonb_build_array(jsonb_build_object(
      'questionId',item.question_id,'storyId',story.id,
      'hasAudio',item.audio_path is not null,'audioMime',item.audio_mime));
  end loop;
  return jsonb_build_object('personId',input_person_id,'stories',result);
end;
$$;
create or replace function public.replace_guest_trial_ring_stories_internal(
  input_token_hash text, input_person_id uuid
) returns jsonb language plpgsql security definer
set search_path=public,auth,pg_temp as $$
declare
  actor uuid := auth.uid();
  trial public.guest_trial_sessions%rowtype;
  bound public.guest_trial_ring_claims%rowtype;
  existing_story public.family_free_stories%rowtype;
  old_session record;
  old_media record;
  family_uuid uuid;
  slot_no smallint;
  retired_sessions uuid[] := '{}'::uuid[];
  prior_status text;
  retired_media jsonb := '[]'::jsonb;
  result jsonb;
begin
  if actor is null or not public.family_place_access_allowed()
    or input_token_hash !~ '^[a-f0-9]{64}$' or input_person_id is null then
    raise exception 'Family app access required' using errcode='42501';
  end if;
  select * into trial from public.guest_trial_sessions
    where token_hash=input_token_hash for update;
  if trial.id is null or trial.origin_kind <> 'self'
    or trial.expires_at <= now()
    or trial.status not in ('active','completed','claimed')
    or (trial.status='claimed' and trial.claimed_user_id is distinct from actor) then
    raise exception 'Trial unavailable' using errcode='42501';
  end if;
  select p.family_id into family_uuid from public.persons p
    join public.families f on f.id=p.family_id
    join public.user_person_links l on l.person_id=p.id
    where p.id=input_person_id and f.owner_user_id=actor
      and l.user_id=actor and l.role='self';
  if family_uuid is null then
    raise exception 'This person is not your self profile' using errcode='42501';
  end if;
  select * into bound from public.guest_trial_ring_claims
    where session_id=trial.id for update;
  if bound.session_id is not null and
    (bound.user_id<>actor or bound.person_id<>input_person_id) then
    raise exception 'Trial already belongs to another person' using errcode='42501';
  end if;
  if exists(select 1 from public.guest_trial_ring_links l
      where l.session_id=trial.id) then
    raise exception 'This trial is already saved' using errcode='23505';
  end if;
  for slot_no in 1..3 loop
    if not exists(select 1 from public.guest_trial_answers a
      where a.session_id=trial.id
        and a.question_id='TY_TRIAL_CHILDHOOD0' || slot_no::text
        and a.transcription_state='complete'
        and (length(btrim(a.transcript))>0 or a.photo_only)) then
      raise exception 'Three complete answers required' using errcode='23514';
    end if;
  end loop;

  -- Lock previous capabilities before their stories. A retired session can
  -- never reapply its old text after this transaction commits.
  for old_session in
    select distinct s.id from public.guest_trial_sessions s
    join public.guest_trial_ring_links l on l.session_id=s.id
    join public.family_free_stories fs on fs.id=l.story_id
    where fs.person_id=input_person_id and fs.question_slot between 1 and 3
      and s.id<>trial.id order by s.id
  loop
    select s.status into prior_status from public.guest_trial_sessions s
      where s.id=old_session.id for update;
    if prior_status='claimed' then
      raise exception 'A purchased trial cannot be replaced here' using errcode='55000';
    end if;
    retired_sessions:=array_append(retired_sessions,old_session.id);
  end loop;
  for existing_story in
    select * from public.family_free_stories s
    where s.person_id=input_person_id and s.question_slot between 1 and 3
    order by s.question_slot for update
  loop
    if exists(select 1 from public.person_story_book_links l
      where l.story_id=existing_story.id) then
      raise exception 'A BOOK-linked story cannot be replaced here' using errcode='55000';
    end if;
    for old_media in select storage_bucket,storage_path
      from public.family_free_story_media
      where story_id=existing_story.id
    loop
      retired_media:=retired_media || jsonb_build_array(jsonb_build_object(
        'bucket',old_media.storage_bucket,'path',old_media.storage_path));
    end loop;
    delete from public.family_free_story_media
      where story_id=existing_story.id;
    delete from public.guest_trial_ring_links
      where story_id=existing_story.id and session_id<>trial.id;
    update public.family_free_stories set
      body='',transcript_raw='',transcript_readable='',transcript_essay='',
      visibility='private',
      question_key='TY_TRIAL_CHILDHOOD0' || existing_story.question_slot::text,
      question_text=case existing_story.question_slot
        when 1 then '幼い頃、どんなところに住んでいましたか？'
        when 2 then 'その頃、よく一緒にいた人を一人思い浮かべてください。どんな人でしたか？'
        else 'その頃、どんな遊びが好きでしたか？' end,
      revision=revision+1,updated_at=now()
      where id=existing_story.id;
  end loop;
  update public.guest_trial_sessions set status='expired',last_used_at=now()
    where id=any(retired_sessions) and status in ('active','completed');
  result:=public.save_guest_trial_to_ring_internal(
    input_token_hash,input_person_id,3::smallint);
  return result || jsonb_build_object('retiredMedia',retired_media);
end;
$$;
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
 if (select count(*) from public.guest_trial_answers a where a.session_id=trial.id
   and a.transcription_state='complete' and (length(btrim(a.transcript))>0 or a.photo_only)
   and a.question_id in ('TY_TRIAL_CHILDHOOD01','TY_TRIAL_CHILDHOOD02','TY_TRIAL_CHILDHOOD03')) <> 3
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
   -- Unmapped childhood stories stay usable in the finished book as well as
   -- in the story viewer. This changes only this claimed story's trial prompts.
   update public.user_questions set chapter='幼い頃',chapter_title_snapshot='幼い頃',is_active=true,meta_json=coalesce(meta_json,'{}'::jsonb)
     || '{"include_in_book_body":true}'::jsonb where id=guest_question.id;

   target := guest_question;
   if exists(select 1 from public.answers a where a.user_id=input_user_id
     and a.sequence_order=target.sequence_order)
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
       'guest_trial_question_id',item.question_id,'guest_trial_version','childhood_v1'),item.saved_at,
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
$function$
;

create function public.sync_personal_book_exclusion()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public as $$
begin
  if old.access_override is not distinct from new.access_override then return new; end if;
  if new.access_override is distinct from 'private_forever' then
    new.answer_personal_only := false;
  elsif not exists (
    select 1 from public.person_story_book_links l
    join public.guest_trial_ring_links g on g.story_id = l.story_id
    join public.guest_trial_answers a on a.session_id = g.session_id and a.question_id = g.question_id
    where l.answer_id = new.id and not a.private_requested
  ) then
    new.answer_personal_only := true;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_personal_book_exclusion() from public, anon, authenticated;
create trigger sync_personal_book_exclusion
before update of access_override on public.answers
for each row execute function public.sync_personal_book_exclusion();

create function public.sync_guest_trial_privacy_from_ring()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public as $$
begin
  if new.visibility is distinct from old.visibility then
    update public.guest_trial_answers a set private_requested = new.visibility = 'private'
    from public.guest_trial_ring_links l
    where l.story_id = new.id and l.session_id = a.session_id and l.question_id = a.question_id;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_guest_trial_privacy_from_ring() from public, anon, authenticated;
create trigger sync_guest_trial_privacy_from_ring
after update of visibility on public.family_free_stories
for each row execute function public.sync_guest_trial_privacy_from_ring();
