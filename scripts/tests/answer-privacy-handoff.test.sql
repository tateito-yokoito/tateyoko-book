-- Run against the isolated TEST database only. All fixture changes roll back.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  viewer_id uuid := gen_random_uuid();
  family_id uuid := gen_random_uuid();
  person_id uuid := gen_random_uuid();
  project_id uuid := gen_random_uuid();
  trial_id uuid := gen_random_uuid();
  photo_id uuid := gen_random_uuid();
  device_id uuid := gen_random_uuid();
  written_question uuid := gen_random_uuid();
  token_hash text := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
  source_path text;
  target_path text;
  trial_story uuid;
  carried_answer uuid;
  written_answer uuid;
  photo_question uuid := gen_random_uuid();
  paid_photo_id uuid := gen_random_uuid();
  paid_photo_path text;
  voice_question uuid := gen_random_uuid();
  paid_voice_answer uuid := gen_random_uuid();
  paid_voice_attempt uuid := gen_random_uuid();
  paid_voice_path text;
  selected_answer uuid;
  result jsonb;
  question_key text := 'TY_TRIAL_CHILDHOOD01';
begin
  insert into auth.users(id) values(owner_id),(viewer_id);
  insert into public.profiles(id) values(owner_id),(viewer_id);
  insert into public.families(id, owner_user_id) values(family_id, owner_id);
  insert into public.persons(id,family_id,display_name) values(person_id,family_id,'隔離TEST回答者');
  insert into public.user_person_links(user_id,person_id,role) values(owner_id,person_id,'self');
  insert into public.family_place_early_access(user_id) values(owner_id),(viewer_id);
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  insert into public.guest_trial_sessions(id,token_hash,origin_kind,creator_ip_hash)
    values(trial_id,token_hash,'self',repeat('a',64));
  source_path := trial_id::text || '/' || question_key || '/' || photo_id::text || '.png';
  insert into storage.objects(bucket_id,name) values('guest-trial-photos',source_path);
  perform public.change_guest_trial_answer_photo(trial_id,question_key,photo_id,source_path);
  perform public.confirm_guest_trial_answer(trial_id,question_key,'',true);
  perform public.confirm_guest_trial_answer(trial_id,'TY_TRIAL_CHILDHOOD02','Two',false);
  perform public.confirm_guest_trial_answer(trial_id,'TY_TRIAL_CHILDHOOD03','Three',false);
  update public.guest_trial_sessions t set status='completed' where t.id=trial_id;
  result:=public.save_guest_trial_to_ring(token_hash,person_id,3::smallint);
  assert jsonb_array_length(result->'stories')=3, 'Ring lost the photo-only trial answer';
  trial_story := (result->'stories'->0->>'storyId')::uuid;
  target_path := owner_id::text || '/' || trial_story::text || '/guest-trial-' || photo_id::text || '.png';
  insert into storage.objects(bucket_id,name) values('photos',target_path);
  assert public.family_free_media_object_exists(trial_story,target_path,'photos'), 'RLS forbids the authenticated Ring copy';
  insert into public.family_free_story_media(story_id,asset_type,storage_bucket,storage_path,uploaded_by)
    values(trial_story,'photo','photos',target_path,owner_id);

  insert into public.book_projects(id,family_id,owner_user_id,subject_person_id,status,project_type,access_status)
    values(project_id,family_id,owner_id,person_id,'active','koebook','paid');
  result := public.claim_guest_trial_copy_internal(token_hash,owner_id,project_id,'{}'::jsonb);
  assert result->>'status'='claimed', 'BOOK handoff failed';
  assert (public.claim_guest_trial_copy_internal(token_hash,owner_id,project_id,'{}'::jsonb)->>'count')::int=3, 'BOOK retry failed';
  select a.id into carried_answer from public.answers a
    where a.book_project_id=project_id and a.question_id=question_key and a.answer_personal_only
      and a.access_override='private_forever';
  assert carried_answer is not null, 'BOOK lost explicit privacy';
  assert (select count(*) from public.media_assets where answer_id=carried_answer and asset_type='photo' and storage_path=target_path)=1, 'BOOK lost or duplicated the photo';
  assert public.family_ring_storage_readable('photos',target_path), 'Owner lost photo access';

  insert into public.user_questions(id,user_id,book_project_id,question_id,sequence_order,is_active,status)
    values(written_question,owner_id,project_id,'TY_Q01',2001,true,'pending');
  insert into public.answer_text_drafts(user_id,book_project_id,sequence_order,device_id,generation,edit_number,base_text_revision,body,state)
    values(owner_id,project_id,2001,device_id,1,1,0,'A paid private answer','active');
  result := public.save_owned_answer_with_privacy('text',jsonb_build_object(
    'input_project_id',project_id,'input_sequence_order',2001,'input_device_id',device_id,
    'input_generation',1,'input_edit_number',1,'input_base_text_revision',0,
    'input_body','A paid private answer','input_reason','initial'),true);
  assert result->>'status'='saved', 'Paid private written save failed';
  written_answer := (result->>'answer_id')::uuid;
  assert exists(select 1 from public.answers where id=written_answer and answer_personal_only
    and access_override='private_forever'), 'Paid writing lost privacy';

  insert into public.user_questions(id,user_id,book_project_id,question_id,sequence_order,is_active,status)
    values(photo_question,owner_id,project_id,'TY_Q02',2002,true,'pending'),
          (voice_question,owner_id,project_id,'TY_Q03',2003,true,'pending');
  paid_photo_path := owner_id::text || '/' || project_id::text || '/' || photo_question::text || '/photo.jpg';
  insert into storage.objects(bucket_id,name) values('photos',paid_photo_path);
  insert into public.book_answer_photo_drafts(id,book_project_id,user_question_id,user_id,storage_path,sort_order)
    values(paid_photo_id,project_id,photo_question,owner_id,paid_photo_path,0);
  result := public.save_owned_answer_with_privacy('photos',jsonb_build_object(
    'input_project_id',project_id,'input_sequence_order',2002,'input_photo_ids',array[paid_photo_id]),true);
  assert result->>'status'='saved', 'Paid private photo save failed';
  assert (select count(*) from public.media_assets where storage_path=paid_photo_path)=1, 'Paid photo duplicated or missing';
  assert public.family_ring_storage_readable('photos',paid_photo_path), 'Owner lost paid photo access';

  paid_voice_path := owner_id::text || '/' || project_id::text || '/' || paid_voice_answer::text || '/voice.m4a';
  insert into storage.objects(bucket_id,name) values('audio',paid_voice_path);
  insert into public.answer_recording_attempts(id,user_id,book_project_id,sequence_order,answer_id,mode,storage_paths)
    values(paid_voice_attempt,owner_id,project_id,2003,paid_voice_answer,'initial',array[paid_voice_path]);
  result := public.save_owned_answer_with_privacy('recording',jsonb_build_object(
    'input_attempt_id',paid_voice_attempt,'input_base_text_revision',0,'input_body','Test voice',
    'input_transcript_raw','Test voice','input_transcript_clean','Test voice',
    'input_transcript_readable','Test voice','input_transcript_essay','','input_selected_style','readable',
    'input_segment_transcripts',array['Test voice'],'input_allow_rewrite',false),true);
  assert result->>'status'='saved', 'Paid private recording save failed';
  assert (select count(*) from public.media_assets where storage_path=paid_voice_path)=1, 'Paid recording duplicated or missing';
  assert public.family_ring_storage_readable('audio',paid_voice_path), 'Owner lost paid recording access';

  begin
    insert into public.book_work_manifests(book_project_id,answer_ids) values(project_id,array[written_answer]);
    raise exception 'Personal answer was allowed in a BOOK manifest';
  exception when insufficient_privilege then null;
  end;

  select a.id into selected_answer from public.answers a where a.book_project_id=project_id
    and a.question_id='TY_TRIAL_CHILDHOOD02';
  begin
    insert into public.book_work_manifests(book_project_id,answer_ids,confirmed_at,snapshot,confirmed_by)
      values(project_id,array[selected_answer],now(),jsonb_build_object('media',jsonb_build_array(
        jsonb_build_object('answer_id',paid_voice_answer))),owner_id);
    raise exception 'Private media was allowed in the finished snapshot';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',viewer_id::text,true);
  assert not public.can_choose_book_answer_privacy(project_id), 'Other user can choose privacy';
  assert not public.family_ring_answer_readable(written_answer), 'Other user can read paid private text';
  assert not public.family_ring_answer_readable(carried_answer), 'Other user can read carried private answer';
  assert not public.family_free_story_can_read(trial_story), 'Other user can read Ring story';
  assert not public.family_ring_storage_readable('photos',target_path), 'Other user can read private photo';
  assert not public.family_ring_storage_readable('photos',paid_photo_path), 'Other user can read private paid photo';
  assert not public.family_ring_storage_readable('audio',paid_voice_path), 'Other user can read private paid audio';
end;
$$;
rollback;
select 'Ring, paid handoff, private text, photo, audio and finished snapshot exclusion passed' as result;
