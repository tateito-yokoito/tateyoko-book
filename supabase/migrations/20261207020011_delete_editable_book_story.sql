-- Production release explicitly approved after TEST. Applies function definitions only; it does not call the deletion function or delete rows.
set local lock_timeout='5s';
create function public.book_story_deletion_allowed(input_project_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.book_projects p
    where p.id=input_project_id and p.owner_user_id=auth.uid() and p.status='active'
      and public.experience_data_allowed(p.id,true)
      and not public.unpaid_trial_project(p.id)
      and not exists(select 1 from public.book_work_manifests w
        where w.book_project_id=p.id and w.confirmed_at is not null)
      and not exists(select 1 from public.voice_publications v
        where v.book_project_id=p.id and (v.status in ('published','disabled') or v.published_at is not null))
  );
$$;

create function public.delete_editable_book_story(
  input_project_id uuid,input_answer_id uuid,input_question_id uuid,input_text_revision bigint
) returns void language plpgsql security definer set search_path='' as $$
declare target public.answers%rowtype; question public.user_questions%rowtype;
begin
  -- Serialize with selection, completion and Ring-to-BOOK linking.
  perform 1 from public.book_projects where id=input_project_id and owner_user_id=auth.uid() for update;
  if not found or not public.book_story_deletion_allowed(input_project_id) then
    raise exception 'この語りは削除できません。' using errcode='42501';
  end if;
  select * into question from public.user_questions
    where id=input_question_id and book_project_id=input_project_id and is_active for update;
  select * into target from public.answers
    where id=input_answer_id and book_project_id=input_project_id for update;
  if question.id is null or target.id is null
    or not public.person_story_linked_answer_readable(target.id)
    or not public.family_ring_answer_readable(target.id)
    or not (target.user_question_id is not distinct from question.id
      or (target.user_question_id is null and target.sequence_order=question.sequence_order
        and (target.question_id is null or target.question_id=question.question_id)))
  then
    raise exception 'この語りは削除できません。' using errcode='42501';
  end if;
  if target.text_revision is distinct from input_text_revision then
    raise exception '語りが更新されています。一覧を開き直してご確認ください。' using errcode='PT409';
  end if;

  -- Keep separate Ring stories and any reused original files. Remove the
  -- BOOK answer, its editable attachments/editions and their associations.
  delete from public.person_story_book_links where answer_id=target.id;
  delete from public.family_ring_story_editions where answer_id=target.id;
  delete from public.family_ring_story_media where answer_id=target.id;
  delete from public.video_stories where source_answer_id=target.id and book_project_id=input_project_id;
  update public.family_uploads set answer_id=null where answer_id=target.id;
  delete from public.book_answer_photo_drafts where answer_id=target.id
    or (book_project_id=input_project_id and user_question_id=question.id and committed_at is null);
  update public.answer_text_drafts
    set body=null,state='discarded',generation=generation+1,base_text_revision=0,updated_at=now()
    where book_project_id=input_project_id and sequence_order=question.sequence_order;
  update public.book_work_manifests
    set answer_ids=array_remove(answer_ids,target.id),revision=revision+1
    where book_project_id=input_project_id and target.id=any(answer_ids);
  delete from public.answers where id=target.id;

  if not exists(select 1 from public.answers a where a.book_project_id=input_project_id
    and (a.user_question_id=question.id or (a.user_question_id is null and a.sequence_order=question.sequence_order))) then
    update public.user_questions set status='pending',answered_at=null,
      meta_json=coalesce(meta_json,'{}')||jsonb_build_object('skip_person_story_import',true)
    where id=question.id;
  end if;
end;
$$;

-- The standard question loader automatically imports eligible Ring stories.
-- After an explicit deletion, keep the independent story and skip reimport.
alter function public.attach_person_story_to_book(uuid,uuid) set schema family_private;
create function public.attach_person_story_to_book(input_project_id uuid,input_user_question_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.book_projects where id=input_project_id and owner_user_id=auth.uid() for update;
  if found and exists(select 1 from public.user_questions q
    where q.id=input_user_question_id and q.book_project_id=input_project_id
      and q.meta_json->>'skip_person_story_import'='true') then
    return jsonb_build_object('status','unavailable');
  end if;
  return family_private.attach_person_story_to_book(input_project_id,input_user_question_id);
end;
$$;

revoke all on function family_private.attach_person_story_to_book(uuid,uuid),
  public.attach_person_story_to_book(uuid,uuid),public.book_story_deletion_allowed(uuid),
  public.delete_editable_book_story(uuid,uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function public.attach_person_story_to_book(uuid,uuid),public.book_story_deletion_allowed(uuid),
  public.delete_editable_book_story(uuid,uuid,uuid,bigint) to authenticated;
