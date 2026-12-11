begin;

-- Keep the existing public RPC signatures so a failed save can be retried
-- from an already open review screen. Do not relax the private-update guard.
CREATE FUNCTION family_private.commit_recorded_answer(upload_id uuid, question_uuid uuid,
 text_value text, share boolean, continuation uuid, initial_draft jsonb, initial_metadata jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ declare u family_uploads%rowtype; q user_questions%rowtype; b book_projects%rowtype; answer uuid; sequence integer; prior answers%rowtype;
begin
 select * into u from family_uploads where id=upload_id for update;
 if u.actor_id is distinct from auth.uid() or u.kind<>'audio' or not (family_subject(u.project_id) or family_supporter(u.project_id)) then raise exception 'Forbidden' using errcode='42501'; end if;
 if u.committed_at is not null then return u.answer_id; end if;
 if not experience_data_allowed(u.project_id,true) then raise exception 'Production access suspended'; end if;
 select * into b from book_projects where id=u.project_id;
 select * into q from user_questions where id=question_uuid and book_project_id=u.project_id and is_active for update;
 if q.id is null or not exists(select 1 from storage.objects where bucket_id='audio' and name=u.path) then raise exception 'Recording unavailable'; end if;
 if not family_question_allowed(q.id) then raise exception 'Question requires production access'; end if;
 if length(coalesce(text_value,''))>100000 then raise exception 'Text too long'; end if;
 if continuation is not null then
  select * into prior from answers where id=continuation and book_project_id=u.project_id and user_question_id=q.id for update;
  if prior.id is null or not family_answer_visible(prior.id) then raise exception 'Continuation forbidden'; end if;
  -- Supporters may append to a shared answer, never replace text or sharing.
  answer:=prior.id;
  update answers set transcript_raw=concat_ws(E'\n\n',nullif(transcript_raw,''),nullif(text_value,'')),
   transcript_edited=concat_ws(E'\n\n',nullif(transcript_edited,''),nullif(text_value,'')),
   meta_json=coalesce(meta_json,'{}')||jsonb_build_object('last_actor_user_id',auth.uid()) where id=answer;
 else
  -- Existing unique(user_id,sequence_order) is account-wide, not project-wide.
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
  select coalesce(max(sequence_order),0)+1 into sequence from answers where user_id=auth.uid();
  if initial_draft is null then
   insert into answers(user_id,sequence_order,book_project_id,speaker_person_id,subject_person_id,user_question_id,
     question_id,transcript_raw,transcript_edited,access_override,meta_json)
   values(auth.uid(),sequence,b.id,b.subject_person_id,b.subject_person_id,q.id,q.question_id,
     coalesce(text_value,''),coalesce(text_value,''),case when share then 'inherit' else 'private_forever' end,
     jsonb_build_object('actor_user_id',auth.uid(),'subject_person_id',b.subject_person_id,
       'co_present_attested',not family_subject(b.id))) returning id into answer;
  else
   -- Insert the complete answer once, already private. A collaborator must
   -- never update an existing private answer, even within this transaction.
   insert into answers(user_id,sequence_order,book_project_id,speaker_person_id,subject_person_id,user_question_id,
     question_id,transcript_raw,transcript_clean,transcript_readable,transcript_essay,transcript_edited,
     selected_style,access_override,meta_json)
   values(auth.uid(),sequence,b.id,b.subject_person_id,b.subject_person_id,q.id,q.question_id,
     coalesce(initial_draft->>'transcript',''),coalesce(initial_draft->>'transcriptClean',''),
     coalesce(initial_draft->>'transcriptReadable',''),coalesce(initial_draft->>'transcriptEssay',''),
     coalesce(text_value,''),coalesce(initial_draft->>'selectedStyle','readable'),
     case when share then 'inherit' else 'private_forever' end,
     jsonb_build_object('actor_user_id',auth.uid(),'subject_person_id',b.subject_person_id,
       'co_present_attested',not family_subject(b.id)) || initial_metadata) returning id into answer;
  end if;
 end if;
 insert into media_assets(answer_id,user_id,family_id,book_project_id,person_id,asset_type,storage_path,meta_json)
 values(answer,auth.uid(),b.family_id,b.id,b.subject_person_id,'audio',u.path,jsonb_build_object('actor_user_id',auth.uid(),'segment_id',u.id));
 update family_uploads set committed_at=now(),answer_id=answer where id=u.id;
 update user_questions set status='answered',answered_at=coalesce(answered_at,now()) where id=q.id;
 return answer;
end $function$
;
revoke all on function family_private.commit_recorded_answer(uuid,uuid,text,boolean,uuid,jsonb,jsonb) from public,anon,authenticated;

create or replace function public.family_commit_recording(upload_id uuid,question_uuid uuid,
 text_value text,share boolean,continuation uuid default null)
returns uuid language sql security definer set search_path=pg_catalog,public as $$
 select family_private.commit_recorded_answer(upload_id,question_uuid,text_value,share,continuation,null,null);
$$;

CREATE FUNCTION family_private.commit_voice(uploads uuid[], question_uuid uuid,
 draft jsonb, continuation uuid, photo_metadata jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare first_upload family_uploads%rowtype; u family_uploads%rowtype; b book_projects%rowtype;
 item uuid; answer uuid; style text; display_text text; duration integer;
begin
 if coalesce(cardinality(uploads),0) not between 1 and 5
 or (select count(distinct x) from unnest(uploads) x)<>cardinality(uploads)
 then raise exception 'Invalid uploads'; end if;
 -- Deterministic lock order avoids deadlocks with a reordered request.
 perform 1 from family_uploads where id=any(uploads) order by id for update;
 select * into first_upload from family_uploads where id=uploads[1];
 if first_upload.id is null or first_upload.actor_id is distinct from auth.uid()
 or not (family_subject(first_upload.project_id) or family_supporter(first_upload.project_id))
 then raise exception 'Forbidden' using errcode='42501'; end if;
 if first_upload.committed_at is not null then
  if not exists(select 1 from answers where id=first_upload.answer_id and user_question_id=question_uuid)
  or exists(select 1 from unnest(uploads) x left join family_uploads f on f.id=x
    where f.id is null or f.actor_id<>auth.uid() or f.answer_id is distinct from first_upload.answer_id)
  then raise exception 'Invalid retry'; end if;
  return first_upload.answer_id;
 end if;
 perform family_pending_voice_scope(first_upload.project_id,auth.uid(),uploads);
 style:=coalesce(draft->>'selectedStyle','readable');
 if draft is null or style not in ('clean','readable','essay') or jsonb_typeof(draft)<>'object'
 or octet_length(draft::text)>400000 then raise exception 'Invalid draft'; end if;
 display_text:=coalesce(nullif(draft->>'editedText',''),draft->>'transcriptReadable',draft->>'transcript','');
 duration:=greatest(0,least(1500,coalesce((draft->>'duration')::integer,0)));
 -- The existing commit enforces paid start, target question and continuation
 -- visibility. Supporters still cannot append to an unseen private answer.
 answer:=family_private.commit_recorded_answer(uploads[1],question_uuid,display_text,false,continuation,
   draft,jsonb_build_object('duration_seconds',duration) || coalesce(photo_metadata,'{}'::jsonb));
 select * into b from book_projects where id=first_upload.project_id;
 foreach item in array uploads[2:cardinality(uploads)] loop
  select * into u from family_uploads where id=item;
  insert into media_assets(answer_id,user_id,family_id,book_project_id,person_id,asset_type,storage_path,meta_json)
  values(answer,auth.uid(),b.family_id,b.id,b.subject_person_id,'audio',u.path,
   jsonb_build_object('actor_user_id',auth.uid(),'segment_id',u.id));
  update family_uploads set committed_at=now(),answer_id=answer where id=item;
 end loop;
 return answer;
end $function$
;
revoke all on function family_private.commit_voice(uuid[],uuid,jsonb,uuid,jsonb) from public,anon,authenticated;

create or replace function public.family_commit_voice(uploads uuid[],question_uuid uuid,
 draft jsonb,continuation uuid default null)
returns uuid language sql security definer set search_path=pg_catalog,public as $$
 select family_private.commit_voice(uploads,question_uuid,draft,continuation,null);
$$;

CREATE OR REPLACE FUNCTION public.family_commit_photo_voice(uploads uuid[], question_uuid uuid, draft jsonb, photo_upload uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare photo family_uploads%rowtype; audio family_uploads%rowtype; b book_projects%rowtype; answer uuid;
begin
 select * into photo from family_uploads where id=photo_upload for update;
 select * into audio from family_uploads where id=uploads[1];
 if photo.id is null or photo.actor_id is distinct from auth.uid() or photo.kind<>'photo'
 or audio.id is null or photo.project_id<>audio.project_id or not family_creator(photo.project_id)
 or not experience_data_allowed(photo.project_id,true)
 then raise exception 'Forbidden photo' using errcode='42501'; end if;
 if not exists(select 1 from user_questions where id=question_uuid and book_project_id=photo.project_id
   and meta_json->>'onboarding_group'='photo_story')
 or not exists(select 1 from storage.objects where bucket_id='photos' and name=photo.path)
 or (photo.committed_at is null and photo.created_at<now()-interval '1 hour')
 then raise exception 'Photo unavailable'; end if;
 if photo.committed_at is not null and (audio.committed_at is null or photo.answer_id is distinct from audio.answer_id)
 then raise exception 'Invalid photo retry'; end if;
 if audio.committed_at is not null and photo.committed_at is null then raise exception 'Invalid photo retry'; end if;
 answer:=family_private.commit_voice(uploads,question_uuid,draft,null,jsonb_build_object(
   'story_origin','photo','print_title',left(coalesce(nullif(draft->>'photoStoryTitle',''),'この一枚のこと'),200),
   'title_source',coalesce(draft->>'photoStoryTitleSource','fallback'),
   'photo_caption',left(draft->>'photoStoryCaption',1000),'hide_prompt_in_book',true));
 if photo.committed_at is not null then return answer; end if;
 select * into b from book_projects where id=photo.project_id;
 insert into media_assets(answer_id,user_id,family_id,book_project_id,person_id,asset_type,storage_path,meta_json)
 values(answer,auth.uid(),b.family_id,b.id,b.subject_person_id,'photo',photo.path,
   jsonb_build_object('actor_user_id',auth.uid(),'story_origin','photo','part',1,'total_parts',1));
 update family_uploads set answer_id=answer,committed_at=now() where id=photo.id;
 return answer;
end $function$
;

commit;

