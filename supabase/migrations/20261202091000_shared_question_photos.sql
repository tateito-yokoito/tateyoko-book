begin;

create or replace function family_private.can_add_question_photos(project uuid, question uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select auth.uid() is not null and exists(
   select 1 from public.user_questions q join public.book_projects b on b.id=q.book_project_id
   where q.id=question and b.id=project and q.is_active and b.status='active'
     and not public.unpaid_trial_project(b.id) and public.experience_data_allowed(b.id,true)
     and not exists(select 1 from public.book_work_manifests m where m.book_project_id=b.id and m.confirmed_at is not null)
     and (case when public.family_managed(b.id) then public.family_creator(b.id) and public.family_question_allowed(q.id)
       else exists(select 1 from public.project_supporters s where s.book_project_id=b.id and s.status='active'
         and s.supporter_user_id=auth.uid() and s.can_manage_photos and s.meta_json->>'support_role' in ('facilitator','co_manager')) end));
$$;
revoke all on function family_private.can_add_question_photos(uuid,uuid) from public,anon,authenticated;

create or replace function public.register_shared_question_photo(
  input_project_id uuid,input_question_id uuid,input_photo_id uuid,
  input_storage_path text,input_sort_order integer,input_meta jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer
set search_path=public,auth,storage as $$
declare uid uuid:=auth.uid(); q public.user_questions%rowtype;
  p public.book_projects%rowtype; existing public.book_answer_photo_drafts%rowtype;
begin
  if uid is null or input_photo_id is null or input_meta is null
    or jsonb_typeof(input_meta)<>'object' or input_sort_order not between 0 and 1000
    or input_storage_path is distinct from
       uid::text||'/'||input_project_id::text||'/draft/'||input_photo_id::text||'.jpg' then
    raise exception 'Invalid photo draft' using errcode='22023';
  end if;
  select * into q from public.user_questions where id=input_question_id
    and family_private.can_add_question_photos(input_project_id,input_question_id) and book_project_id=input_project_id and is_active is true;
  select * into p from public.book_projects where id=input_project_id;
  if q.id is null or p.id is null or p.status<>'active'
    or public.unpaid_trial_project(input_project_id)
    or exists(select 1 from public.book_work_manifests w
      where w.book_project_id=input_project_id and w.confirmed_at is not null)
    or not exists(select 1 from storage.objects o
      where o.bucket_id='photos' and o.name=input_storage_path) then
    raise exception 'Photo draft unavailable' using errcode='42501';
  end if;
  select * into existing from public.book_answer_photo_drafts where id=input_photo_id;
  if existing.id is not null then
    if existing.user_id<>uid or existing.book_project_id<>input_project_id
      or existing.user_question_id<>input_question_id
      or existing.storage_path<>input_storage_path or existing.committed_at is not null then
      raise exception 'Photo draft conflict' using errcode='40001';
    end if;
    return jsonb_build_object('status','saved','id',existing.id);
  end if;
  if (select count(*) from public.book_answer_photo_drafts
      where user_id=uid and user_question_id=input_question_id and committed_at is null)>=10 then
    raise exception 'Too many photos' using errcode='22023'; end if;
  insert into public.book_answer_photo_drafts
    (id,book_project_id,user_question_id,user_id,storage_path,sort_order,meta_json)
  values (input_photo_id,input_project_id,input_question_id,uid,input_storage_path,
    input_sort_order,input_meta);
  return jsonb_build_object('status','saved','id',input_photo_id);
end;
$$;

-- The existing voice/text RPC still performs its own authorization and commit.
-- Attach the exact drafts selected by this operator in that same transaction.
create or replace function public.finish_shared_question_photos(p uuid,q uuid,photos uuid[],operation text,payload jsonb)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare actor uuid:=auth.uid(); target uuid; question public.user_questions%rowtype;
  project public.book_projects%rowtype; sequence integer;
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
   perform pg_advisory_xact_lock(hashtextextended(project.owner_user_id::text,0));
   select coalesce(max(sequence_order),0)+1 into sequence from public.answers where user_id=project.owner_user_id;
   insert into public.answers(user_id,book_project_id,subject_person_id,speaker_person_id,user_question_id,question_id,sequence_order,selected_style,access_override,meta_json)
     values(project.owner_user_id,p,project.subject_person_id,project.subject_person_id,q,question.question_id,sequence,'readable',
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
revoke all on function public.register_shared_question_photo(uuid,uuid,uuid,text,integer,jsonb), public.finish_shared_question_photos(uuid,uuid,uuid[],text,jsonb) from public,anon;
grant execute on function public.register_shared_question_photo(uuid,uuid,uuid,text,integer,jsonb), public.finish_shared_question_photos(uuid,uuid,uuid[],text,jsonb) to authenticated;
commit;
