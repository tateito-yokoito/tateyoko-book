begin;

-- Keep existing grants and saved answers. Change defaults only for new BOOK answers.

CREATE OR REPLACE FUNCTION public.book_answer_lock_state(p uuid, target uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when family_private.can_change_book_answer_lock(p) then
    case when target is null then false else (
      select coalesce(a.access_override='private_forever',false) or a.answer_personal_only
      from public.answers a where a.id=target and a.book_project_id=p
        and public.person_story_linked_answer_readable(a.id) and public.family_ring_answer_readable(a.id)
    ) end
  end;
$function$;

CREATE OR REPLACE FUNCTION family_private.commit_voice(uploads uuid[], question_uuid uuid, draft jsonb, continuation uuid, photo_metadata jsonb)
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
 -- Authors with the BOOK privacy control share new voice answers by default.
 answer:=family_private.commit_recorded_answer(uploads[1],question_uuid,display_text,
   family_private.can_change_book_answer_lock(first_upload.project_id),continuation,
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
end $function$;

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
       case when public.family_managed(p) and not family_private.can_change_book_answer_lock(p)
         then 'private_forever' else 'inherit' end,jsonb_build_object('actor_user_id',actor)) returning id into target;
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

CREATE OR REPLACE FUNCTION public.save_shared_book_answer_with_lock(p uuid, q uuid, photos uuid[], operation text, payload jsonb, locked boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target uuid; prior_answers uuid[]; current_lock boolean;
begin
  if locked is null or not family_private.can_change_book_answer_lock(p) then
    raise exception 'Story unavailable' using errcode='42501';
  end if;
  perform 1 from public.user_questions where id=q and book_project_id=p and is_active for update;
  if not found then raise exception 'Question unavailable' using errcode='42501'; end if;
  select array(select id from public.answers where book_project_id=p and user_question_id=q)
    into prior_answers;

  if cardinality(photos)>0 then
    target:=public.finish_shared_question_photos(p,q,photos,operation,payload);
  else
    case operation
      when 'text' then target:=public.save_supported_story_text(p,q,payload->>'input_text');
      when 'family_voice' then target:=public.family_commit_voice(
        array(select jsonb_array_elements_text(payload->'uploads')::uuid),q,payload->'draft',null);
      when 'photo_voice' then target:=public.family_commit_photo_voice(
        array(select jsonb_array_elements_text(payload->'uploads')::uuid),q,payload->'draft',(payload->>'photo_upload')::uuid);
      when 'legacy_voice' then target:=public.append_supporter_recording(p,q,(payload->>'input_answer_id')::uuid,
        payload->>'input_transcript_raw',payload->>'input_transcript_readable',payload->>'input_transcript_essay',
        payload->>'input_selected_style',array(select jsonb_array_elements_text(payload->'input_storage_paths')),
        (payload->>'input_duration_seconds')::numeric);
      else raise exception 'Unknown answer operation';
    end case;
  end if;
  if not exists(select 1 from public.answers where id=target and book_project_id=p and user_question_id=q) then
    raise exception 'Story unavailable' using errcode='42501';
  end if;
  current_lock:=public.book_answer_lock_state(p,target);
  if target=any(prior_answers) then
    if current_lock is distinct from locked then
      raise exception 'Story changed' using errcode='40001';
    end if;
    return target;
  end if;
  -- Older tabs may still hold the old automatic true. Preserve the draft
  -- rather than treating an unconfirmed true as a choice to share or lock.
  if locked and (payload->'explicit_answer_lock') is distinct from 'true'::jsonb then
    raise exception 'Reload the review to confirm the privacy setting' using errcode='22023';
  end if;
  perform public.set_book_answer_lock(p,target,locked,current_lock);
  return target;
end;
$function$;

commit;
