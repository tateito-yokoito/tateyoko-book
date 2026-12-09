begin;

create function family_private.can_change_book_answer_lock(project_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from public.book_projects p
    where p.id=project_id and p.status='active' and p.access_status in ('paid','gifted','legacy')
      and (public.family_subject(p.id) or public.family_ring_is_self(p.subject_person_id)
        or family_private.manages_book_answers(p.id,auth.uid()))
      and not public.book_role_is_helper(p.id)
      and public.experience_data_allowed(p.id,true)
      and not exists (select 1 from public.book_work_manifests w
        where w.book_project_id=p.id and w.confirmed_at is not null)
  );
$$;
revoke all on function family_private.can_change_book_answer_lock(uuid) from public,anon,authenticated;

create function public.book_answer_lock_state(p uuid, target uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select case when family_private.can_change_book_answer_lock(p) then
    case when target is null then public.family_managed(p) else (
      select coalesce(a.access_override='private_forever',false) or a.answer_personal_only
      from public.answers a where a.id=target and a.book_project_id=p
        and public.person_story_linked_answer_readable(a.id) and public.family_ring_answer_readable(a.id)
    ) end
  end;
$$;

-- An explicit change updates the BOOK answer and its existing exclusion flag together.
create function public.set_book_answer_lock(p uuid, target uuid, locked boolean, expected boolean)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare current_lock boolean;
begin
  perform 1 from public.answers a where a.id=target and a.book_project_id=p for update;
  current_lock:=public.book_answer_lock_state(p,target);
  if target is null or current_lock is null or locked is null or expected is null then
    raise exception 'Story unavailable' using errcode='42501';
  end if;
  if current_lock is distinct from expected then
    if current_lock=locked then return current_lock; end if;
    raise exception 'Story changed' using errcode='40001';
  end if;
  update public.answers set
    access_override=case when locked then 'private_forever' else 'inherit' end,
    answer_personal_only=locked
  where id=target and book_project_id=p;
  return locked;
end;
$$;

create or replace function public.family_ring_guard_private_answer_update()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare editable constant text[]:=array['transcript_raw','transcript_clean','transcript_readable',
  'transcript_essay','transcript_edited','selected_style','access_override','updated_at','text_revision','meta_json'];
begin
  if auth.uid() is not null
    and (old.access_override='private_forever' or old.answer_personal_only or exists (
      select 1 from public.family_ring_story_editions e where e.answer_id=old.id and e.visibility='private'))
    and not coalesce(public.family_ring_is_self(coalesce(old.subject_person_id,
      (select p.subject_person_id from public.book_projects p where p.id=old.book_project_id))),false)
    and not (old.book_project_id is null and old.subject_person_id is null and old.user_id=auth.uid()) then
    if family_private.can_change_book_answer_lock(old.book_project_id)
      and public.person_story_linked_answer_readable(old.id)
      and new.access_override=(case when new.answer_personal_only then 'private_forever' else 'inherit' end)
      and (to_jsonb(old) - array['access_override','answer_personal_only','updated_at','text_revision']) is not distinct from
          (to_jsonb(new) - array['access_override','answer_personal_only','updated_at','text_revision']) then
      return new;
    end if;
    if family_private.manages_book_answers(old.book_project_id,auth.uid())
      and public.experience_data_allowed(old.book_project_id,true)
      and public.person_story_linked_answer_readable(old.id)
      and (new.meta_json is not distinct from old.meta_json or new.meta_json =
        coalesce(old.meta_json,'{}'::jsonb)||jsonb_build_object('last_actor_user_id',auth.uid()))
      and (to_jsonb(old) - editable) is not distinct from (to_jsonb(new) - editable) then
      return new;
    end if;
    raise exception 'This story belongs only to its subject' using errcode='42501';
  end if;
  return new;
end;
$$;

-- Commit the answer, attachments and initial lock in one transaction.
create function public.save_shared_book_answer_with_lock(
  p uuid,q uuid,photos uuid[],operation text,payload jsonb,locked boolean
) returns uuid language plpgsql security definer set search_path = ''
as $$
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
  perform public.set_book_answer_lock(p,target,locked,current_lock);
  return target;
end;
$$;

revoke all on function public.book_answer_lock_state(uuid,uuid),public.set_book_answer_lock(uuid,uuid,boolean,boolean),
  public.save_shared_book_answer_with_lock(uuid,uuid,uuid[],text,jsonb,boolean) from public,anon;
grant execute on function public.book_answer_lock_state(uuid,uuid),public.set_book_answer_lock(uuid,uuid,boolean,boolean),
  public.save_shared_book_answer_with_lock(uuid,uuid,uuid[],text,jsonb,boolean) to authenticated;

commit;
