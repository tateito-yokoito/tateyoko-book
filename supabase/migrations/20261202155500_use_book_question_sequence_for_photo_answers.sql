begin;
-- Preserve the same project/question sequence used by text editing and resume.
create or replace function public.finish_shared_question_photos(p uuid,q uuid,photos uuid[],operation text,payload jsonb)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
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
     values(project.owner_user_id,p,project.subject_person_id,project.subject_person_id,q,question.question_id,question.sequence_order,'readable',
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
$$;
commit;
