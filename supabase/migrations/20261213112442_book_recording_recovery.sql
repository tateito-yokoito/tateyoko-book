-- Keep uploaded voice in the owner's recording attempt until its text is saved.
alter table public.answer_recording_attempts
  add column deferred_at timestamptz,
  add column deferred_private boolean not null default false;

alter policy answer_recording_attempts_owner_insert on public.answer_recording_attempts
  with check (auth.uid()=user_id and state='planned' and committed_at is null
    and deferred_at is null and not deferred_private
    and exists(select 1 from public.user_questions q where q.user_id=answer_recording_attempts.user_id
      and q.book_project_id=answer_recording_attempts.book_project_id
      and q.sequence_order=answer_recording_attempts.sequence_order));

create function family_private.save_book_recording(
  input_attempt_id uuid, input_base_text_revision bigint, input_body text,
  input_transcript_raw text, input_transcript_clean text,
  input_transcript_readable text, input_transcript_essay text,
  input_selected_style text, input_segment_transcripts text[] default null,
  input_allow_rewrite boolean default false,
  defer_transcription boolean default false, defer_private boolean default false
) returns jsonb language plpgsql security definer set search_path=public,auth,storage as $$
declare
  uid uuid := auth.uid();
  t public.answer_recording_attempts%rowtype;
  q public.user_questions%rowtype;
  p public.book_projects%rowtype;
  access jsonb;
  a public.answers%rowtype;
  old_body text;
  path text;
  index_no integer := 0;
  prefix_a text;
  prefix_b text;
begin
  if uid is null or input_attempt_id is null or input_base_text_revision < 0 then
    raise exception 'Invalid recording request'; end if;
  select * into t from public.answer_recording_attempts
    where id=input_attempt_id and user_id=uid for update;
  if t.id is null then raise exception 'Recording attempt unavailable'; end if;
  if t.state='committed' then
    select * into a from public.answers where id=t.answer_id;
    return jsonb_build_object('status','saved','answer_id',a.id,
      'text_revision',a.text_revision,'already_committed',true);
  end if;
  select * into q from public.user_questions where user_id=uid
    and book_project_id=t.book_project_id and sequence_order=t.sequence_order
    and is_active is true for update;
  select * into p from public.book_projects where id=t.book_project_id;
  if q.id is null or p.id is null or p.status<>'active'
    or not public.experience_data_allowed(p.id,true)
    or (public.family_managed(p.id) and not public.family_creator(p.id,uid))
    or (not public.family_managed(p.id) and p.owner_user_id<>uid and not exists(
      select 1 from public.project_supporters s where s.book_project_id=p.id
        and s.supporter_user_id=uid and s.status='active' and s.can_operate_recording))
    or (public.unpaid_trial_project(t.book_project_id)
      and not public.unpaid_trial_question(t.book_project_id,q.id)) then
    raise exception 'Question unavailable' using errcode='42501'; end if;
  if q.sequence_order>4
    and q.question_id is distinct from 'BOOK_OPTIONAL_OPENING_FREE'
    and q.meta_json->>'onboarding_group' is distinct from 'trial_experience' then
    access := public.get_experience_access(p.id);
    if access->>'policy_version' <> 'legacy' and access->>'main_started_at' is null then
      return jsonb_build_object('status','main_start_required',
        'production_started',access->>'production_started_at' is not null);
    end if;
  end if;
  if defer_transcription and (t.mode<>'initial' or coalesce(cardinality(t.storage_paths),0)=0
      or (defer_private and not public.can_choose_book_answer_privacy(p.id))) then
    raise exception 'Recording cannot be deferred' using errcode='42501';
  end if;

  select * into a from public.answers where user_id=uid
    and book_project_id=t.book_project_id and sequence_order=t.sequence_order for update;
  if t.mode='initial' and a.id is not null then
    return jsonb_build_object('status','answer_conflict','answer_revision',a.text_revision);
  end if;
  if t.mode<>'initial' and (a.id is null or a.id<>t.answer_id) then
    return jsonb_build_object('status','answer_conflict');
  end if;
  if a.id is not null and (a.book_project_id is not null and a.book_project_id<>t.book_project_id
    or a.text_revision<>input_base_text_revision) then
    return jsonb_build_object('status','answer_conflict','answer_revision',a.text_revision);
  end if;
  if a.id is null and input_base_text_revision<>0 then
    return jsonb_build_object('status','answer_conflict','answer_revision',0);
  end if;
  if t.mode='replace' and public.is_person_story_linked_answer(a.id) then
    return jsonb_build_object('status','linked_audio_protected');
  end if;
  if not defer_transcription and t.mode<>'voice_only' and (input_body is null or length(btrim(input_body))=0
    or length(input_body)>100000) then raise exception 'Answer text unavailable'; end if;
  if input_segment_transcripts is not null
    and cardinality(input_segment_transcripts) <> cardinality(t.storage_paths) then
    raise exception 'Recording transcripts do not match source files';
  end if;
  if t.mode='append' then
    old_body := coalesce(a.transcript_edited,a.transcript_readable,
      a.transcript_clean,a.transcript_raw,a.snippet,'');
    if not input_allow_rewrite and left(input_body,length(old_body)+2) <> old_body || E'\n\n' then
      return jsonb_build_object('status','append_base_changed');
    end if;
  end if;
  prefix_a := uid::text || '/' || t.book_project_id::text || '/' || t.answer_id::text || '/';
  prefix_b := uid::text || '/' || t.answer_id::text || '/';
  foreach path in array t.storage_paths loop
    if (left(path,length(prefix_a))<>prefix_a and left(path,length(prefix_b))<>prefix_b)
      or not exists(select 1 from storage.objects o where o.bucket_id='audio' and o.name=path)
      or exists(select 1 from public.media_assets x where x.storage_path=path) then
      raise exception 'Recording file unavailable';
    end if;
  end loop;

  if defer_transcription then
    update public.answer_recording_attempts set
      deferred_at=coalesce(deferred_at,now()), deferred_private=deferred_private or defer_private
      where id=t.id;
    update public.user_questions set answered_at=coalesce(answered_at,now()), status='answered'
      where id=q.id and status is distinct from 'answered';
    return jsonb_build_object('status','voice_saved','answer_id',t.answer_id);
  end if;

  if a.id is null then
    insert into public.answers
      (id,user_id,book_project_id,subject_person_id,user_question_id,
       question_id,sequence_order,transcript_raw,transcript_clean,
       transcript_readable,transcript_essay,transcript_edited,
       selected_style,text_revision,answer_personal_only,access_override)
    values (t.answer_id,uid,t.book_project_id,p.subject_person_id,q.id,
      q.question_id,t.sequence_order,input_transcript_raw,input_transcript_clean,
      input_transcript_readable,input_transcript_essay,input_body,
      coalesce(input_selected_style,'readable'),1,t.deferred_private,
      case when t.deferred_private then 'private_forever' else 'inherit' end)
    returning * into a;
  elsif t.mode<>'voice_only' then
    old_body := coalesce(a.transcript_edited,a.transcript_readable,
      a.transcript_clean,a.transcript_raw,a.snippet,'');
    if a.text_revision=0 and old_body<>'' then
      insert into public.answer_text_versions(answer_id,user_id,text_revision,body,reason)
      values(a.id,uid,0,old_body,'initial') on conflict do nothing;
    end if;
    update public.answers set
      transcript_edited=input_body,
      transcript_raw=input_transcript_raw,
      transcript_clean=input_transcript_clean,
      transcript_readable=input_transcript_readable,
      transcript_essay=input_transcript_essay,
      selected_style=coalesce(input_selected_style,selected_style),
      text_revision=text_revision+1,
      book_project_id=coalesce(book_project_id,t.book_project_id),
      user_question_id=coalesce(user_question_id,q.id)
      where id=a.id returning * into a;
  end if;

  if t.mode<>'voice_only' then
    insert into public.answer_text_versions(answer_id,user_id,text_revision,body,reason)
    values(a.id,uid,a.text_revision,input_body,
      case when t.mode='initial' then 'initial' else t.mode end);
  end if;

  if t.mode='replace' then
    perform public.archive_current_answer_audio(a.id,uid);
  end if;

  foreach path in array t.storage_paths loop
    index_no := index_no+1;
    insert into public.media_assets
      (answer_id,user_id,family_id,book_project_id,person_id,
       asset_type,storage_path,meta_json)
    values (a.id,uid,p.family_id,t.book_project_id,p.subject_person_id,
      'audio',path,jsonb_build_object('part',index_no,
        'audio_purpose',case when t.mode='initial' then 'answer' else t.mode end,
        'transcript',coalesce(input_segment_transcripts[index_no],input_transcript_raw,''),
        'attempt_id',t.id));
  end loop;
  update public.user_questions set answered_at=coalesce(answered_at,now()),
    status='answered' where id=q.id;
  update public.answer_recording_attempts set state='committed',committed_at=now()
    where id=t.id;
  return jsonb_build_object('status','saved','answer_id',a.id,
    'text_revision',a.text_revision,'already_committed',false);
end; $$;

revoke all on function family_private.save_book_recording(uuid,bigint,text,text,text,text,text,text,text[],boolean,boolean,boolean)
  from public,anon,authenticated;

create or replace function public.commit_answer_recording_with_segments(
  input_attempt_id uuid, input_base_text_revision bigint, input_body text,
  input_transcript_raw text, input_transcript_clean text, input_transcript_readable text,
  input_transcript_essay text, input_selected_style text,
  input_segment_transcripts text[] default null, input_allow_rewrite boolean default false
) returns jsonb language sql security definer set search_path='' as $$
  select family_private.save_book_recording(input_attempt_id,input_base_text_revision,input_body,
    input_transcript_raw,input_transcript_clean,input_transcript_readable,input_transcript_essay,
    input_selected_style,input_segment_transcripts,input_allow_rewrite);
$$;

create function public.defer_book_voice_transcription(input_attempt_id uuid, input_private boolean default false)
returns jsonb language sql security definer set search_path='' as $$
  select family_private.save_book_recording(input_attempt_id,0,null,null,null,null,null,null,
    null,false,true,coalesce(input_private,false));
$$;
revoke all on function public.defer_book_voice_transcription(uuid,boolean) from public,anon,authenticated;
grant execute on function public.defer_book_voice_transcription(uuid,boolean) to authenticated;

alter table public.ops_error_incidents drop constraint ops_error_incidents_kind_check;
alter table public.ops_error_incidents add constraint ops_error_incidents_kind_check
  check (kind in ('voice_recording_failed','voice_upload_failed','voice_transcription_failed','answer_save_failed'));

create or replace function public.track_ops_error_activity()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $function$
declare
  target public.ops_error_incidents%rowtype;
  point text;
  code text;
  status_code integer;
  question_id uuid;
  attempt_id uuid;
  next_count integer;
begin
  if new.action in ('voice_recording_succeeded', 'voice_upload_succeeded', 'voice_transcription_succeeded', 'book_voice_save_succeeded', 'answer_created', 'answer_updated') then
    update public.ops_error_incidents i set
      status = 'resolved', resolved_at = new.created_at,
      notification_claimed_at = null
    where i.status in ('open', 'investigating')
      and i.actor_user_id = new.actor_user_id
      and i.book_project_id is not distinct from new.book_project_id
      and (case when new.action='voice_recording_succeeded' then
        (i.user_question_id::text is not distinct from new.metadata->>'user_question_id')
      else i.answer_id is not distinct from new.answer_id end)
      and i.kind = case when new.action = 'voice_upload_succeeded'
        then 'voice_upload_failed' when new.action='voice_recording_succeeded' then 'voice_recording_failed'
        when new.action='voice_transcription_succeeded' then 'voice_transcription_failed'
        else 'answer_save_failed' end;
    return new;
  end if;

  if new.outcome <> 'failure' or new.action not in (
    'voice_recording_failed', 'voice_upload_failed', 'voice_transcription_failed', 'answer_save_failed'
  ) then return new; end if;

  point := coalesce(nullif(left(new.metadata ->> 'failure_point', 40), ''),
    nullif(left(new.metadata ->> 'stage', 40), ''), 'unknown');
  if point !~ '^[a-z_]{1,40}$' then point := 'unknown'; end if;
  code := nullif(left(new.metadata ->> 'error_code', 40), '');
  if code !~ '^[A-Za-z0-9_-]{1,40}$' then code := null; end if;
  if (new.metadata ->> 'http_status') ~ '^[0-9]{3}$' then
    status_code := (new.metadata ->> 'http_status')::integer;
  end if;
  if (new.metadata ->> 'user_question_id') ~
    '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    question_id := (new.metadata ->> 'user_question_id')::uuid;
  end if;
  if (new.metadata ->> 'attempt_id') ~
    '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    attempt_id := (new.metadata ->> 'attempt_id')::uuid;
  end if;

  -- Serialize only equivalent failures so simultaneous retries cannot create
  -- two open incidents. A later failure after 30 minutes starts a new case.
  perform pg_advisory_xact_lock(hashtextextended(concat_ws(':', new.action,
    coalesce(new.actor_user_id::text, ''),
    coalesce(new.book_project_id::text, ''), point), 0));
  select * into target from public.ops_error_incidents i
  where i.kind = new.action
    and i.actor_user_id is not distinct from new.actor_user_id
    and i.book_project_id is not distinct from new.book_project_id
    and i.failure_point = point
    and i.status in ('open', 'investigating')
    and i.last_seen_at >= new.created_at - interval '30 minutes'
  order by i.last_seen_at desc limit 1 for update;

  if found then
    next_count := target.attempt_count + 1;
    update public.ops_error_incidents set
      attempt_count = next_count,
      last_seen_at = new.created_at,
      last_activity_log_id = new.id,
      error_code = coalesce(code, error_code),
      http_status = coalesce(status_code, http_status),
      user_question_id = coalesce(question_id, user_question_id),
      answer_id = coalesce(new.answer_id, answer_id),
      importance = case when next_count >= 3 then 'urgent'
        when next_count >= 2 then 'review' else 'record' end
    where id = target.id;
  else
    insert into public.ops_error_incidents (
      kind, failure_point, error_code, http_status, actor_user_id,
      book_project_id, user_question_id, answer_id, first_seen_at,
      last_seen_at, last_activity_log_id, importance
    ) values (
      new.action, point, code, status_code, new.actor_user_id,
      new.book_project_id, question_id, new.answer_id, new.created_at,
      new.created_at, new.id, case
        when new.action in ('voice_transcription_failed','answer_save_failed') and
          (coalesce(status_code,0)>=500 or code='42501') then 'review'
        else 'record' end
    ) returning * into target;
  end if;
  insert into public.ops_error_incident_events (
    activity_log_id, incident_id, occurred_at, attempt_id
  ) values (new.id, target.id, new.created_at, attempt_id);
  return new;
end;
$function$;

revoke all on function public.track_ops_error_activity() from public, anon, authenticated;
