begin;

create or replace function family_private.can_add_question_photos(project uuid, question uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select auth.uid() is not null and exists(
   select 1 from public.user_questions q join public.book_projects b on b.id=q.book_project_id
   where q.id=question and b.id=project and q.is_active and b.status='active'
     and not public.unpaid_trial_project(b.id) and public.experience_data_allowed(b.id,true)
     and not exists(select 1 from public.book_work_manifests m where m.book_project_id=b.id and m.confirmed_at is not null)
     and (case when public.family_managed(b.id) then public.family_creator(b.id) and public.family_question_allowed(q.id)
       else b.owner_user_id=auth.uid() or exists(select 1 from public.project_supporters s where s.book_project_id=b.id and s.status='active'
         and s.supporter_user_id=auth.uid() and s.can_manage_photos) end));
$$;
revoke all on function family_private.can_add_question_photos(uuid,uuid) from public,anon,authenticated;


-- A committed answer is resolved through the same visibility check used by
-- this actor's BOOK workspace. A question ID alone is insufficient.
create function public.attach_book_question_photo(p uuid, q uuid, target uuid, photo uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare d public.book_answer_photo_drafts%rowtype; a public.answers%rowtype;
  b public.book_projects%rowtype; allowed boolean;
begin
  if family_private.can_add_question_photos(p,q) is not true then
    raise exception 'Photo unavailable' using errcode='42501';
  end if;
  select * into a from public.answers where id=target and book_project_id=p and user_question_id=q for update;
  select * into b from public.book_projects where id=p;
  if a.id is null then raise exception 'Photo unavailable' using errcode='42501'; end if;
  if public.family_managed(p) then allowed:=public.family_answer_visible(target);
  elsif b.owner_user_id=auth.uid() then allowed:=a.user_id=auth.uid();
  elsif public.is_project_co_manager(p) then
    select exists(select 1 from public.get_co_manager_stories(p) v where v.answer_id=target) into allowed;
  else
    select exists(select 1 from public.get_supporter_book_stories(p) v where v.answer_id=target) into allowed;
  end if;
  if allowed is not true then raise exception 'Photo unavailable' using errcode='42501'; end if;
  select * into d from public.book_answer_photo_drafts
    where id=photo and book_project_id=p and user_question_id=q and user_id=auth.uid() for update;
  if d.id is null or d.answer_id is not null and d.answer_id<>target then
    raise exception 'Photo unavailable' using errcode='42501';
  end if;
  if d.answer_id=target then return target; end if;
  if not exists(select 1 from storage.objects where bucket_id='photos' and name=d.storage_path) then
    raise exception 'Photo unavailable'; end if;
  insert into public.media_assets(answer_id,user_id,family_id,book_project_id,person_id,asset_type,storage_path,meta_json)
    values(target,a.user_id,b.family_id,p,b.subject_person_id,'photo',d.storage_path,
      jsonb_build_object('actor_user_id',auth.uid()));
  update public.book_answer_photo_drafts set answer_id=target,committed_at=now() where id=photo;
  return target;
end;
$$;
revoke all on function public.attach_book_question_photo(uuid,uuid,uuid,uuid) from public,anon;
grant execute on function public.attach_book_question_photo(uuid,uuid,uuid,uuid) to authenticated;
commit;
