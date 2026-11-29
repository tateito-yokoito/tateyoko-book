begin;

-- Existing project-level consents remain in force for their original purpose.
-- A locked BOOK answer needs its own explicit production grant.
create table family_private.book_review_consents (
  answer_id uuid not null references public.answers(id) on delete cascade,
  delegate_user_id uuid not null references auth.users(id) on delete cascade,
  consented_by_user_id uuid not null references auth.users(id) on delete cascade,
  consent_basis text not null check (consent_basis in ('subject','proxy_attestation')),
  recorded_at timestamptz not null default now(),
  primary key(answer_id,delegate_user_id)
);
alter table family_private.book_review_consents enable row level security;
revoke all on family_private.book_review_consents from public,anon,authenticated;

create function public.book_private_review_allowed(input_answer uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select auth.uid() is not null and exists(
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
revoke all on function public.book_private_review_allowed(uuid) from public,anon;
grant execute on function public.book_private_review_allowed(uuid) to authenticated;

create or replace function public.family_ring_answer_readable(input_answer_id uuid)
returns boolean language sql security definer set search_path=public,auth as $$
  select not exists (
    select 1 from public.answers a left join public.family_ring_story_editions e on e.answer_id=a.id
    where a.id=input_answer_id and a.subject_person_id is not null
      and (a.access_override='private_forever' or a.answer_personal_only or e.visibility='private')
      and not public.family_ring_is_self(a.subject_person_id)
      and not public.book_private_review_allowed(a.id));
$$;

create function family_private.can_consent_to_book_review(project uuid, actor uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select actor is not null and exists(select 1 from public.book_projects p
    where p.id=project and p.status='active' and (
      exists(select 1 from public.user_person_links l where l.person_id=p.subject_person_id and l.user_id=actor and l.role='self')
      or (p.owner_user_id=actor and not exists(select 1 from public.user_person_links l
        where l.person_id=p.subject_person_id and l.role='self')
        and exists(select 1 from public.family_production_consents c where c.project_id=p.id
          and c.supporter_user_id=actor and c.subject_intent_confirmed and c.revoked_at is null))
    ));
$$;
revoke all on function family_private.can_consent_to_book_review(uuid,uuid) from public,anon,authenticated;

create function public.book_private_review_options(input_project uuid)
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
        where u.id<>auth.uid() and (u.id=p.owner_user_id or public.is_project_co_manager(p.id,u.id))
      ) d)
  );
end;
$$;

create function public.set_book_private_review(input_project uuid,input_answer uuid,input_delegate uuid,input_allow boolean)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare p public.book_projects%rowtype; actor uuid:=auth.uid(); basis text;
begin
  if input_allow is null or input_delegate is null or input_delegate=actor
    or not family_private.can_consent_to_book_review(input_project,actor) then
    raise exception 'ご本人の同意が必要です' using errcode='42501';
  end if;
  select * into p from public.book_projects where id=input_project for update;
  if (input_allow and input_delegate is distinct from p.owner_user_id
      and not public.is_project_co_manager(p.id,input_delegate))
    or not exists(select 1 from public.answers a where a.id=input_answer
      and a.book_project_id=p.id and a.subject_person_id=p.subject_person_id
      and (not input_allow or (a.access_override='private_forever' and not exists (
        select 1 from public.person_story_book_links l join public.family_free_stories s on s.id=l.story_id
        where l.answer_id=a.id and s.visibility='private')))) then
    raise exception '語りと制作担当者を確認してください' using errcode='42501';
  end if;
  if input_allow then
    basis:=case when public.family_ring_is_self(p.subject_person_id) then 'subject' else 'proxy_attestation' end;
    insert into family_private.book_review_consents(answer_id,delegate_user_id,consented_by_user_id,consent_basis)
      values(input_answer,input_delegate,actor,basis)
      on conflict(answer_id,delegate_user_id) do update set consented_by_user_id=actor,
        consent_basis=basis,recorded_at=now();
  else
    delete from family_private.book_review_consents where answer_id=input_answer and delegate_user_id=input_delegate;
  end if;
  return true;
end;
$$;

revoke all on function public.book_private_review_options(uuid),public.set_book_private_review(uuid,uuid,uuid,boolean)
  from public,anon;
grant execute on function public.book_private_review_options(uuid),public.set_book_private_review(uuid,uuid,uuid,boolean)
  to authenticated;

create policy explicit_book_private_answer_read on public.answers for select to authenticated
  using (public.book_private_review_allowed(id));
create policy explicit_book_private_media_read on public.media_assets for select to authenticated
  using (public.book_private_review_allowed(answer_id));
create policy explicit_book_private_video_read on public.video_stories for select to authenticated
  using (public.book_private_review_allowed(source_answer_id));

create function public.book_private_review_storage(input_bucket text,input_path text)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select (input_bucket in ('audio','photos','videos') and exists(
    select 1 from public.media_assets m where m.storage_path=input_path
      and public.book_private_review_allowed(m.answer_id)))
    or (input_bucket='audio' and exists(
      select 1 from public.answer_audio_archive m where m.storage_path=input_path
        and public.book_private_review_allowed(m.answer_id)))
    or (input_bucket='videos' and exists(
      select 1 from public.video_stories v where input_path in(v.video_storage_path,v.audio_storage_path,v.poster_storage_path)
        and public.book_private_review_allowed(v.source_answer_id)));
$$;
revoke all on function public.book_private_review_storage(text,text) from public,anon;
grant execute on function public.book_private_review_storage(text,text) to authenticated;
create policy explicit_book_private_storage_read on storage.objects for select to authenticated
  using (public.book_private_review_storage(bucket_id,name));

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
    or (not family_private.can_consent_to_book_review(p,auth.uid())
      and not public.book_private_review_allowed(a)) then raise exception 'Forbidden' using errcode='42501';end if;
 update answers set access_override=case when share then 'inherit' else 'private_forever' end where id=a;
end $function$
;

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
  if target_project_id is null or not (public.is_project_co_manager(target_project_id) or exists (
    select 1 from public.book_projects bp where bp.id=target_project_id
      and bp.owner_user_id=auth.uid()))
    or not public.experience_data_allowed(target_project_id,true)
    or not public.family_ring_answer_readable(input_answer_id) then
    raise exception 'この語りを編集できません' using errcode='42501'; end if;
  if length(coalesce(input_book_text,'')) > 50000 then
    raise exception '文章が長すぎます' using errcode='22023'; end if;
  if was_private is distinct from input_private and
    not family_private.can_consent_to_book_review(target_project_id,auth.uid())
    and not public.book_private_review_allowed(input_answer_id) then
    raise exception 'ロックの変更には本人の同意が必要です' using errcode='42501';
  end if;
  update public.answers set transcript_edited=input_book_text,
    access_override=case when input_private then 'private_forever' else 'inherit' end
    where id=input_answer_id;
  return true;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.family_answer_visible(a uuid, u uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select u=auth.uid() and public.family_ring_answer_readable(a)
    and exists(select 1 from public.answers x where x.id=a
      and public.person_story_linked_answer_readable(x.id)
      and (public.book_private_review_allowed(x.id) or public.family_creator(x.book_project_id,u)
        or (x.access_override<>'private_forever'
          and public.shared_story_recipient_can_view(x.book_project_id))));
$function$
;

CREATE OR REPLACE FUNCTION public.issue_project_role_invite(input_book_project_id uuid, input_role text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare target_project public.book_projects%rowtype;
declare target_invite public.project_invites%rowtype;
begin
  if auth.uid() is null then raise exception 'ログインが必要です' using errcode='42501'; end if;
  if input_role not in ('supporter', 'co_manager') then
    raise exception '招待の権限を確認できません' using errcode='22023';
  end if;
  select * into target_project from public.book_projects
    where id=input_book_project_id and status='active';
  if target_project.id is null or (target_project.owner_user_id <> auth.uid()
    and not public.is_project_co_manager(input_book_project_id)) then
    raise exception 'この物語の招待を作れません' using errcode='42501';
  end if;
  insert into public.project_invites (
    book_project_id, inviter_user_id, invitee_email, role, status,
    auto_share_on_accept, claim_token, expires_at
  ) values (
    input_book_project_id, auth.uid(), null, input_role, 'pending',
    false, encode(extensions.gen_random_bytes(32), 'hex'), now()+interval '14 days'
  ) returning * into target_invite;
  return jsonb_build_object('invite_id', target_invite.id,
    'token', target_invite.claim_token, 'role', target_invite.role,
    'expires_at', target_invite.expires_at);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.accept_project_role_invite(input_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare target_invite public.project_invites%rowtype;
declare target_project public.book_projects%rowtype;
declare current_person_id uuid;
begin
  if auth.uid() is null then raise exception 'ログインが必要です' using errcode='42501'; end if;
  if length(coalesce(input_token,'')) <> 64 then
    raise exception '招待リンクを確認できません' using errcode='22023'; end if;
  select * into target_invite from public.project_invites
    where claim_token=input_token for update;
  if target_invite.id is null or target_invite.status<>'pending'
     or target_invite.expires_at<=now()
     or target_invite.role not in ('supporter','co_manager') then
    raise exception '招待リンクが無効か期限切れです' using errcode='22023';
  end if;
  if target_invite.invitee_email is null or not exists (
    select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null
      and lower(btrim(u.email))=lower(btrim(target_invite.invitee_email))) then
    raise exception '本人確認付きの招待リンクを発行し直してください' using errcode='42501';
  end if;
  select * into target_project from public.book_projects
    where id=target_invite.book_project_id and status='active';
  if target_project.id is null or target_project.owner_user_id=auth.uid() then
    raise exception 'この招待は受け取れません' using errcode='42501'; end if;
  select person_id into current_person_id from public.user_person_links
    where user_id=auth.uid() and role='self' order by created_at limit 1;
  if target_invite.role='supporter' and exists (
    select 1 from public.project_supporters ps
    where ps.book_project_id=target_project.id and ps.supporter_user_id=auth.uid()
      and ps.status='active' and ps.meta_json ->> 'support_role'='co_manager'
  ) then
    raise exception 'すでに共同管理者として参加しています' using errcode='22023';
  end if;
  insert into public.project_supporters (
    book_project_id,supporter_user_id,supporter_person_id,granted_by_user_id,
    status,can_operate_recording,can_manage_photos,can_edit_book_text,
    can_build_book,can_view_raw_audio,can_change_sharing,can_change_legacy,
    can_delete_story,revoked_at,meta_json
  ) values (
    target_project.id,auth.uid(),current_person_id,target_invite.inviter_user_id,
    'active',true,true,true,true,
    target_invite.role='co_manager',target_invite.role='co_manager',
    false,false,null,
    jsonb_build_object('support_role',case when target_invite.role='co_manager'
      then 'co_manager' else 'helper' end,'source','project_role_link',
      'invite_id',target_invite.id)
  ) on conflict on constraint project_supporters_project_user_unique
  do update set
    status='active',revoked_at=null,
    can_operate_recording=true,can_manage_photos=true,
    can_edit_book_text=true,can_build_book=true,
    can_view_raw_audio=excluded.can_view_raw_audio,
    can_change_sharing=excluded.can_change_sharing,
    can_change_legacy=false,can_delete_story=false,
    meta_json=coalesce(project_supporters.meta_json,'{}'::jsonb)
      || excluded.meta_json,updated_at=now();
  update public.project_invites set status='accepted',accepted_at=now()
    where id=target_invite.id;
  return jsonb_build_object('success',true,'book_project_id',target_project.id,
    'role',target_invite.role);
end;
$function$
;

create function public.clear_book_review_when_unlocked()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  delete from family_private.book_review_consents where answer_id=new.id;
  return new;
end;
$$;
revoke all on function public.clear_book_review_when_unlocked() from public,anon,authenticated;
create trigger clear_book_review_when_unlocked after update of access_override on public.answers
  for each row when (old.access_override='private_forever' and new.access_override is distinct from 'private_forever')
  execute function public.clear_book_review_when_unlocked();

commit;
