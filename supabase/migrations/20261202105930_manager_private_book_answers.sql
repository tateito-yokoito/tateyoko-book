begin;
set local lock_timeout='3s';

create or replace function family_private.is_book_production_manager(project uuid, actor uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select actor is not null and exists (
   select 1 from public.book_projects p where p.id=project and p.status='active'
   and (p.owner_user_id=actor or exists (
     select 1 from public.project_supporters s where s.book_project_id=p.id
       and s.status='active' and s.supporter_user_id=actor and s.meta_json->>'support_role'='facilitator')));
$$;
revoke all on function family_private.is_book_production_manager(uuid,uuid) from public,anon,authenticated;

create or replace function public.book_private_review_allowed(input_answer uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select exists (
    select 1 from public.answers a where a.id=input_answer
      and family_private.is_book_production_manager(a.book_project_id,auth.uid())
      and public.experience_data_allowed(a.book_project_id,false)
      and (a.access_override='private_forever' or a.answer_personal_only or exists (
        select 1 from public.family_ring_story_editions e where e.answer_id=a.id and e.visibility='private'))
      and public.person_story_linked_answer_readable(a.id)
  ) or exists(
    select 1 from public.answers a
    join public.book_projects p on p.id=a.book_project_id and p.subject_person_id=a.subject_person_id
    join family_private.book_review_consents c on c.answer_id=a.id
    where a.id=input_answer and p.status='active' and c.delegate_user_id=auth.uid()
      and (p.owner_user_id=auth.uid() or exists(
        select 1 from public.project_supporters s where s.book_project_id=p.id
          and s.supporter_user_id=auth.uid() and s.status='active' and s.meta_json->>'support_role'='co_manager'
          and s.updated_at<=c.recorded_at))
      and (exists(select 1 from public.user_person_links l where l.person_id=a.subject_person_id
          and l.user_id=c.consented_by_user_id and l.role='self')
        or (c.consent_basis='proxy_attestation' and c.consented_by_user_id=p.owner_user_id
          and not exists(select 1 from public.user_person_links l where l.person_id=a.subject_person_id and l.role='self')
          and exists(select 1 from public.family_production_consents f
            where f.project_id=p.id and f.supporter_user_id=p.owner_user_id
              and f.subject_intent_confirmed and f.revoked_at is null)))
      and not exists(select 1 from public.person_story_book_links l join public.family_free_stories s on s.id=l.story_id
        where l.answer_id=a.id and s.visibility='private')
  );
$$;

create or replace function public.family_ring_guard_private_answer_update()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare editable constant text[]:=array['transcript_raw','transcript_clean','transcript_readable',
  'transcript_essay','transcript_edited','selected_style','access_override','updated_at','text_revision','meta_json'];
begin
  if auth.uid() is not null and old.subject_person_id is not null
    and (old.access_override='private_forever' or old.answer_personal_only or exists (
      select 1 from public.family_ring_story_editions e
      where e.answer_id=old.id and e.visibility='private'))
    and not public.family_ring_is_self(old.subject_person_id) then
    if family_private.is_book_production_manager(old.book_project_id,auth.uid())
      and public.experience_data_allowed(old.book_project_id,true)
      and public.person_story_linked_answer_readable(old.id)
      and (new.meta_json is not distinct from old.meta_json or new.meta_json =
        coalesce(old.meta_json,'{}'::jsonb)||jsonb_build_object('last_actor_user_id',auth.uid()))
      and (to_jsonb(old) - editable) is not distinct from (to_jsonb(new) - editable) then
      return new;
    end if;
    if public.book_private_review_allowed(old.id)
      and public.experience_data_allowed(old.book_project_id,true)
      and new.access_override in ('private_forever','inherit')
      and (to_jsonb(new) - array['transcript_edited','access_override','updated_at','text_revision'])
        is not distinct from
        (to_jsonb(old) - array['transcript_edited','access_override','updated_at','text_revision']) then
      return new;
    end if;
    raise exception 'This story belongs only to its subject' using errcode='42501';
  end if;
  return new;
end;
$$;


create or replace function public.book_private_review_options(input_project uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if not family_private.can_consent_to_book_review(input_project,auth.uid()) then
    raise exception 'ご本人の同意が必要です' using errcode='42501';
  end if;
  return jsonb_build_object(
    'answers',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'label',
      coalesce(nullif(q.question_text_snapshot,''),'語り '||a.sequence_order)) order by a.sequence_order,a.created_at),'[]'::jsonb)
      from public.answers a left join public.user_questions q on q.id=a.user_question_id
      where a.book_project_id=input_project and a.access_override='private_forever'
        and not exists(select 1 from public.person_story_book_links l join public.family_free_stories s on s.id=l.story_id
          where l.answer_id=a.id and s.visibility='private')),
    'delegates',(select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',d.name,'allowed',d.allowed)),'[]'::jsonb)
      from (
        select u.id,coalesce(nullif(pr.name,''),'制作担当者') name,
          array(select c.answer_id from family_private.book_review_consents c join public.answers a on a.id=c.answer_id
            where c.delegate_user_id=u.id and a.book_project_id=p.id) allowed
        from auth.users u join public.book_projects p on p.id=input_project
        left join public.profiles pr on pr.id=u.id
        where u.id<>auth.uid() and public.is_project_co_manager(p.id,u.id) and not family_private.is_book_production_manager(p.id,u.id)
      ) d)
  );
end;
$$;


CREATE OR REPLACE FUNCTION public.get_co_manager_stories(input_book_project_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare result jsonb;
begin
  if not (public.is_project_co_manager(input_book_project_id) or family_private.is_book_production_manager(input_book_project_id,auth.uid()))
    or not public.experience_data_allowed(input_book_project_id,false) then
    raise exception 'この物語を閲覧できません' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'answer_id',a.id,'sequence_order',a.sequence_order,
    'book_text',coalesce(nullif(a.transcript_edited,''),nullif(a.transcript_readable,''),
      nullif(a.transcript_clean,''),''),
    'created_at',a.created_at,'question_id',uq.question_id,
    'question_text',coalesce(uq.custom_question_text,uq.question_text_snapshot,''),
    'chapter_title',coalesce(uq.chapter_title_snapshot,uq.chapter,'その他'),
    'access_override',a.access_override
  ) order by a.sequence_order,a.created_at),'[]'::jsonb) into result
  from public.answers a left join public.user_questions uq on uq.id=a.user_question_id
  where a.book_project_id=input_book_project_id
    and public.person_story_linked_answer_readable(a.id)
    and public.family_ring_answer_readable(a.id);
  return result;
end;
$function$;
CREATE OR REPLACE FUNCTION public.get_co_manager_media(input_book_project_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare result jsonb;
begin
  if not (public.is_project_co_manager(input_book_project_id) or family_private.is_book_production_manager(input_book_project_id,auth.uid()))
    or not public.experience_data_allowed(input_book_project_id,false) then
    raise exception 'この物語を閲覧できません' using errcode='42501'; end if;
  select coalesce(jsonb_agg(item order by item->>'created_at'),'[]'::jsonb)
    into result from (
    select jsonb_build_object(
      'media_id',ma.id,'answer_id',ma.answer_id,'storage_path',ma.storage_path,
      'asset_type',ma.asset_type,'meta_json',ma.meta_json,'created_at',ma.created_at
    ) item
    from public.media_assets ma left join public.answers a on a.id=ma.answer_id
    where coalesce(ma.book_project_id,a.book_project_id)=input_book_project_id
      and ma.asset_type in ('photo','audio','video')
      and (ma.answer_id is null or (public.person_story_linked_answer_readable(ma.answer_id)
        and public.family_ring_answer_readable(ma.answer_id)))
    union all
    select jsonb_build_object(
      'media_id',vs.id,'answer_id',vs.source_answer_id,
      'storage_path',vs.video_storage_path,'asset_type','video',
      'meta_json',vs.metadata,'created_at',vs.created_at)
    from public.video_stories vs
    where vs.book_project_id=input_book_project_id
      and vs.video_storage_path is not null
      and (vs.source_answer_id is null or
        (public.person_story_linked_answer_readable(vs.source_answer_id)
          and public.family_ring_answer_readable(vs.source_answer_id)))
  ) items;
  return result;
end;
$function$;
CREATE OR REPLACE FUNCTION public.update_co_manager_story(input_answer_id uuid, input_book_text text, input_private boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare target_project_id uuid; was_private boolean;
begin
  select book_project_id,access_override='private_forever' into target_project_id,was_private from public.answers
    where id=input_answer_id for update;
  if target_project_id is null or not (public.is_project_co_manager(target_project_id) or family_private.is_book_production_manager(target_project_id,auth.uid()))
    or not public.experience_data_allowed(target_project_id,true)
    or not public.family_ring_answer_readable(input_answer_id) then
    raise exception 'この語りを編集できません' using errcode='42501'; end if;
  if length(coalesce(input_book_text,'')) > 50000 then
    raise exception '文章が長すぎます' using errcode='22023'; end if;
  if was_private is distinct from input_private and
    not family_private.is_book_production_manager(target_project_id,auth.uid()) and not family_private.can_consent_to_book_review(target_project_id,auth.uid())
    and not public.book_private_review_allowed(input_answer_id) then
    raise exception 'ロックの変更には本人の同意が必要です' using errcode='42501';
  end if;
  update public.answers set transcript_edited=input_book_text,
    access_override=case when input_private then 'private_forever' else 'inherit' end
    where id=input_answer_id;
  return true;
end;
$function$;
CREATE OR REPLACE FUNCTION public.family_set_answer_sharing(a uuid, share boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p uuid;
begin
 select book_project_id into p from answers where id=a for update;
 if share is null or not family_creator(p) or not experience_data_allowed(p,true)
    or not public.family_ring_answer_readable(a)
    or (not family_private.is_book_production_manager(p,auth.uid()) and not family_private.can_consent_to_book_review(p,auth.uid())
      and not public.book_private_review_allowed(a)) then raise exception 'Forbidden' using errcode='42501';end if;
 update answers set access_override=case when share then 'inherit' else 'private_forever' end where id=a;
end $function$;
create or replace function family_private.can_add_question_photos(project uuid, question uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select auth.uid() is not null and exists(
   select 1 from public.user_questions q join public.book_projects b on b.id=q.book_project_id
   where q.id=question and b.id=project and q.is_active and b.status='active'
     and not public.unpaid_trial_project(b.id) and public.experience_data_allowed(b.id,true)
     and not exists(select 1 from public.book_work_manifests m where m.book_project_id=b.id and m.confirmed_at is not null)
     and (case when public.family_managed(b.id) then public.family_creator(b.id) and public.family_question_allowed(q.id)
       else family_private.is_book_production_manager(b.id,auth.uid()) or exists(select 1 from public.project_supporters s where s.book_project_id=b.id and s.status='active'
         and s.supporter_user_id=auth.uid() and s.can_manage_photos) end));
$$;

create or replace function public.attach_book_question_photo(p uuid, q uuid, target uuid, photo uuid)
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
  elsif family_private.is_book_production_manager(p,auth.uid()) then allowed:=public.person_story_linked_answer_readable(target);
  elsif public.is_project_co_manager(p) then
    select exists(select 1 from jsonb_array_elements(public.get_co_manager_stories(p)) v where v->>'answer_id'=target::text) into allowed;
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

create or replace function public.question_photo_upload_access(object_path text, changing boolean)
returns boolean language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare d public.book_answer_photo_drafts%rowtype;
begin
  select * into d from public.book_answer_photo_drafts where storage_path=object_path
    and committed_at is not null;
  if not found then return true; end if;
  if changing then
    return not exists(select 1 from public.media_assets where storage_path=object_path and asset_type='photo');
  end if;
  if auth.uid() is distinct from d.user_id then return true; end if;
  if family_private.is_book_production_manager(d.book_project_id,auth.uid()) then
    return public.experience_data_allowed(d.book_project_id,false) and public.person_story_linked_answer_readable(d.answer_id);
  end if;
  if public.family_managed(d.book_project_id) then return public.family_answer_visible(d.answer_id); end if;
  if public.is_project_co_manager(d.book_project_id) then
    return exists(select 1 from jsonb_array_elements(public.get_co_manager_stories(d.book_project_id)) s where s->>'answer_id'=d.answer_id::text);
  end if;
  return exists(select 1 from public.answers a where a.id=d.answer_id
    and coalesce(a.access_override,'inherit')<>'private_forever'
    and public.family_ring_answer_readable(a.id) and public.person_story_linked_answer_readable(a.id)
    and (public.supporter_can_view_shared_story(d.book_project_id)
      or public.shared_story_recipient_can_view(d.book_project_id)));
end;
$$;

CREATE OR REPLACE FUNCTION public.family_edit_story(p uuid, answer_id uuid, style text, body text, expected jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a answers%rowtype;
begin
 if not (family_creator(p) or family_private.is_book_production_manager(p,auth.uid())) or not experience_data_allowed(p,true) then raise exception 'Subject access required' using errcode='42501'; end if;
 select * into a from answers where id=answer_id and book_project_id=p for update;
 if a.id is null or not public.person_story_linked_answer_readable(a.id) or not public.family_ring_answer_readable(a.id) then raise exception 'Story unavailable'; end if;
 if style is null or style not in ('clean','readable','essay') or body is null or octet_length(body)>400000 then raise exception 'Invalid draft'; end if;
 -- Lost response retry is safe; a concurrent edit must not be overwritten.
 if a.selected_style=style and a.transcript_edited=body then return; end if;
 if expected is null or jsonb_build_object('style',a.selected_style,'body',a.transcript_edited) is distinct from expected
 then raise exception 'Story changed; reload before editing' using errcode='40001'; end if;
 update answers set selected_style=style,transcript_edited=body,
 meta_json=coalesce(meta_json,'{}')||jsonb_build_object('last_actor_user_id',auth.uid()) where id=a.id;
end $function$;

commit;
