begin;

alter table family_private.household_invites add column start_join boolean;
grant execute on function public.book_completion_supporter_only(uuid,uuid) to service_role;

-- Keep an approved linked-subject purchase tied to its recorded consent.
create function public.guard_household_purchase_approval()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
  if old.onboarding_preferences->>'family_place_person_id' is not null
    and new.onboarding_preferences->>'household_purchase_approval'
      is distinct from old.onboarding_preferences->>'household_purchase_approval' then
    raise exception 'BOOK制作の本人同意を変更できません' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_household_purchase_approval() from public,anon,authenticated;
create trigger guard_household_purchase_approval before update of onboarding_preferences
  on public.book_projects for each row execute function public.guard_household_purchase_approval();

create function family_private.confirmed_book_start(target uuid,issuer uuid)
returns uuid language sql stable security definer set search_path=pg_catalog,public as $$
  select i.id from family_private.household_invites i join public.user_person_links l
    on l.person_id=i.person_id and l.user_id=i.accepted_by and l.role='self'
    where i.person_id=target and i.issuer_id=issuer and i.start_join is not null
      and i.accepted_at is not null and i.cancelled_at is null and i.expires_at>now()
    order by i.accepted_at desc,i.id limit 1;
$$;
revoke all on function family_private.confirmed_book_start(uuid,uuid) from public,anon,authenticated;

create function public.request_family_book_start(input_person uuid,input_join boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare actor uuid:=auth.uid(); target public.persons%rowtype; linked uuid; token text;
begin
  if actor is null or input_join is null or not public.family_place_access_allowed() then
    raise exception '制作を依頼できません' using errcode='42501';
  end if;
  select p.* into target from public.persons p join public.families f on f.id=p.family_id
    where p.id=input_person and f.owner_user_id=actor for update of p;
  select l.user_id into linked from public.user_person_links l
    where l.person_id=target.id and l.role='self' order by l.created_at,l.id limit 1;
  if target.id is null or linked is null or linked=actor
    or (select count(*) from public.user_person_links where person_id=target.id and role='self')<>1
    or not family_private.joined_household(target.family_id,linked)
    or exists(select 1 from public.book_projects p where p.subject_person_id=target.id and p.status='active') then
    raise exception 'ご本人の参加状況か、すでにあるBOOKを確認してください' using errcode='42501';
  end if;
  if (select count(*) from family_private.household_invites where issuer_id=actor
    and created_at>now()-interval '15 minutes')>=20 then
    raise exception '時間をおいてから招待を作成してください' using errcode='22023';
  end if;
  update family_private.household_invites set cancelled_at=now()
    where person_id=target.id and issuer_id=actor and start_join is not null
      and accepted_at is null and cancelled_at is null;
  token:=encode(extensions.gen_random_bytes(32),'hex');
  insert into family_private.household_invites
    (token_hash,family_id,person_id,issuer_id,recipient_user_id,include_family,books,start_join)
    values(extensions.digest(token,'sha256'),target.family_id,target.id,actor,linked,false,'[]'::jsonb,input_join);
  return jsonb_build_object('token',token);
end;
$$;
revoke all on function public.request_family_book_start(uuid,boolean) from public,anon;
grant execute on function public.request_family_book_start(uuid,boolean) to authenticated;

create or replace function public.preview_family_invitation(input_token text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog,public as $$
declare inv family_private.household_invites%rowtype;
begin
  if input_token !~ '^[a-f0-9]{64}$' then return null; end if;
  select * into inv from family_private.household_invites where token_hash=extensions.digest(input_token,'sha256');
  if inv.id is null or inv.cancelled_at is not null or inv.expires_at<=now()
    or not coalesce(family_private.household_recipient_matches(inv,auth.uid()),false) then return null; end if;
  return jsonb_build_object('person_name',(select display_name from public.persons where id=inv.person_id),
    'include_family',inv.include_family,'start_join',inv.start_join,'accepted',inv.accepted_at is not null,
    'books',(select coalesce(jsonb_agg(jsonb_build_object('title',p.title,'role',x.role)
      order by case when x.role='subject' then 0 else 1 end,p.created_at,p.id),'[]'::jsonb)
      from jsonb_to_recordset(inv.books) x(project_id uuid,role text)
      join public.book_projects p on p.id=x.project_id));
end;
$$;

create or replace function public.accept_family_invitation(input_token text, input_consent boolean)
returns jsonb language plpgsql security definer set search_path = pg_catalog,public as $$
declare actor uuid:=auth.uid(); inv family_private.household_invites%rowtype;
  target public.persons%rowtype; item record; project public.book_projects%rowtype;
  existing_binding public.family_subject_bindings%rowtype;
begin
  if actor is null or input_consent is distinct from true or input_token !~ '^[a-f0-9]{64}$' then
    raise exception '招待を確認できません' using errcode='42501';
  end if;
  select * into inv from family_private.household_invites where token_hash=extensions.digest(input_token,'sha256') for update;
  if inv.id is null or inv.cancelled_at is not null or inv.expires_at<=now()
    or not coalesce(family_private.household_recipient_matches(inv,actor),false) then
    raise exception 'このアカウントで招待を受け取れません' using errcode='42501';
  end if;
  if inv.accepted_at is not null then
    if inv.accepted_by<>actor then raise exception '使用済みの招待です' using errcode='42501'; end if;
    return jsonb_build_object('family_id',inv.family_id,'person_id',inv.person_id,'books',inv.books,'include_family',inv.include_family,'start_join',inv.start_join);
  end if;
  -- Serialize claims for the same account or existing person, and recheck all
  -- selected grants at acceptance. Failure rolls back the entire invitation.
  perform 1 from auth.users where id=actor for update;
  select * into target from public.persons where id=inv.person_id and family_id=inv.family_id for update;
  if target.id is null or exists(select 1 from public.user_person_links l
      join public.persons p on p.id=l.person_id where l.role='self'
      and ((l.person_id=target.id and l.user_id<>actor)
        or (l.user_id=actor and p.family_id=inv.family_id and l.person_id<>target.id)))
    or (inv.include_family and not exists(select 1 from public.families f where f.id=inv.family_id and f.owner_user_id=inv.issuer_id)) then
    raise exception '家系図の本人情報を確認してください' using errcode='42501';
  end if;

  if inv.start_join is not null then
    if not exists(select 1 from public.families f where f.id=inv.family_id and f.owner_user_id=inv.issuer_id)
      or not exists(select 1 from public.user_person_links l where l.person_id=target.id
        and l.user_id=actor and l.role='self') then
      raise exception '制作の同意を確認できません' using errcode='42501';
    end if;
    update family_private.household_invites set accepted_at=now(),accepted_by=actor where id=inv.id;
    return jsonb_build_object('person_id',inv.person_id,'start_join',inv.start_join,'books','[]'::jsonb);
  end if;

  insert into public.user_person_links(user_id,person_id,role) values(actor,target.id,'self')
    on conflict(user_id,person_id) do update set role='self';
  if inv.include_family then
    insert into public.family_memberships(family_id,user_id,person_id,relationship_label,invited_by_user_id,status,accepted_at)
      values(inv.family_id,actor,target.id,'other',inv.issuer_id,'active',now())
      on conflict(family_id,user_id) do update set person_id=excluded.person_id,status='active',
        revoked_at=null,updated_at=now()
        where family_memberships.person_id is null or family_memberships.person_id=excluded.person_id;
    if not found then raise exception '既存の家族参加情報を確認してください' using errcode='42501'; end if;
  end if;
  for item in select * from jsonb_to_recordset(inv.books) as x(project_id uuid,role text) order by project_id loop
    select * into project from public.book_projects where id=item.project_id for update;
    if not family_private.can_invite_to_book(item.project_id,inv.issuer_id)
      or project.family_id is distinct from inv.family_id
      or (project.subject_person_id=target.id) is distinct from (item.role='subject') then
      raise exception '招待されたBOOKの制作状況または権限が変わりました' using errcode='42501';
    end if;
    if item.role='subject' then
      select * into existing_binding from public.family_subject_bindings where person_id=target.id for update;
      if (existing_binding.subject_user_id is not null and existing_binding.subject_user_id<>actor)
        or exists(select 1 from public.family_subject_bindings s
           where s.subject_user_id=actor and s.person_id<>target.id)
        or exists(select 1 from public.project_participants p where p.book_project_id=project.id
          and p.person_id=target.id and p.role in ('subject','speaker') and p.user_id<>actor) then
        raise exception '既存のBOOKの本人情報を確認してください' using errcode='42501';
      end if;
      insert into public.family_subject_bindings(person_id,subject_user_id,initiated_by,claimed_at,
        consent_version,progress_enabled,production_mode)
        values(target.id,actor,inv.issuer_id,now(),'household-invite-v1',true,'supporter')
        on conflict(person_id) do update set subject_user_id=excluded.subject_user_id,claimed_at=excluded.claimed_at,
          consent_version=excluded.consent_version,progress_enabled=true
          where family_subject_bindings.subject_user_id is null;
      update public.project_participants set user_id=actor where book_project_id=project.id
        and person_id=target.id and role in ('subject','speaker') and user_id is null;
      insert into public.project_participants(book_project_id,person_id,user_id,role,invite_status)
        select project.id,target.id,actor,roles.role,'active' from (values ('subject'),('speaker')) roles(role)
        where not exists(select 1 from public.project_participants p where p.book_project_id=project.id
          and p.person_id=target.id and p.role=roles.role);
    elsif project.owner_user_id<>actor then
      -- An invitation never changes an active role or imports a private-story consent.
      insert into public.project_supporters(book_project_id,supporter_user_id,supporter_person_id,
        granted_by_user_id,status,can_operate_recording,can_manage_photos,can_edit_book_text,can_build_book,
        can_view_raw_audio,can_change_sharing,can_change_legacy,can_delete_story,meta_json)
        values(project.id,actor,target.id,inv.issuer_id,'active',true,true,true,true,false,false,false,false,
          jsonb_build_object('support_role',case when item.role='co_manager' then 'co_manager' else 'helper' end,
            'source','household_role_link','invite_id',inv.id))
        on conflict on constraint project_supporters_project_user_unique do update
          set status='active',revoked_at=null,supporter_person_id=excluded.supporter_person_id,
            granted_by_user_id=excluded.granted_by_user_id,can_operate_recording=true,can_manage_photos=true,
            can_edit_book_text=true,can_build_book=true,can_view_raw_audio=false,can_change_sharing=false,
            can_change_legacy=false,can_delete_story=false,meta_json=excluded.meta_json,updated_at=now()
          where project_supporters.status<>'active';
    end if;
  end loop;
  update family_private.household_invites set accepted_at=now(),accepted_by=actor where id=inv.id;
  return jsonb_build_object('family_id',inv.family_id,'person_id',inv.person_id,'books',inv.books,'include_family',inv.include_family,'start_join',inv.start_join);
end;
$$;

CREATE OR REPLACE FUNCTION public.family_place_book_purchase_state(input_person_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare actor uuid := auth.uid(); target public.persons%rowtype;
  existing public.book_projects%rowtype;
begin
  if actor is null or not public.family_place_access_allowed() then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  select p.* into target from public.persons p join public.families f
    on f.id=p.family_id where p.id=input_person_id and f.owner_user_id=actor;
  if target.id is null then raise exception 'Forbidden' using errcode='42501'; end if;
  if exists(select 1 from public.voice_publications v
      join public.book_projects b on b.id=v.book_project_id
      where b.subject_person_id=target.id and v.status='published') then
    return jsonb_build_object('state','purchased','person_id',target.id);
  end if;
  select * into existing from public.book_projects b
    where b.subject_person_id=target.id and b.status='active'
    order by case when b.access_status in ('paid','gifted','legacy') then 0 else 1 end,
      b.created_at desc,b.id desc limit 1;
  if existing.id is null and family_private.confirmed_book_start(target.id,actor) is null and exists(select 1 from public.user_person_links l
      where l.person_id=target.id and l.role='self' and l.user_id<>actor) then
    return jsonb_build_object('state','subject_consent_required','person_id',target.id);
  end if;
  if existing.id is null then return jsonb_build_object('state','available','person_id',target.id); end if;
  return jsonb_build_object('state',case
      when existing.access_status in ('paid','gifted','legacy') then 'purchased'
      when existing.owner_user_id=actor and
        existing.onboarding_preferences->>'family_place_person_id'=target.id::text
        then 'reserved'
      else 'unavailable' end,
    'person_id',target.id,
    'project_id',case when existing.owner_user_id=actor and
      existing.onboarding_preferences->>'family_place_person_id'=target.id::text
      then existing.id else null end);
end $function$
;

CREATE OR REPLACE FUNCTION public.family_place_prepare_book_purchase(input_person_id uuid, input_creation_key uuid DEFAULT gen_random_uuid())
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare actor uuid := auth.uid(); target public.persons%rowtype;
  approval uuid; existing public.book_projects%rowtype; question_set_id uuid; result uuid;
begin
  if actor is null or not public.family_place_access_allowed() or input_creation_key is null then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtext(input_person_id::text));
  select p.* into target from public.persons p join public.families f
    on f.id=p.family_id where p.id=input_person_id and f.owner_user_id=actor for update of p;
  if target.id is null then raise exception 'Forbidden' using errcode='42501'; end if;
  approval:=family_private.confirmed_book_start(target.id,actor);
  if approval is null and not exists(select 1 from public.book_projects p where p.subject_person_id=target.id
      and p.owner_user_id=actor and p.onboarding_preferences->>'household_purchase_approval' is not null
      and p.status='active' and p.access_status not in ('paid','gifted','legacy')) and exists(select 1 from public.user_person_links l where l.person_id=target.id
      and l.role='self' and l.user_id<>actor) then
    raise exception 'ご本人の同意が必要です' using errcode='42501';
  end if;
  if exists(select 1 from public.voice_publications v
      join public.book_projects b on b.id=v.book_project_id
      where b.subject_person_id=target.id and v.status='published') then
    raise exception 'この人物の完成済みBOOKがあります' using errcode='23505';
  end if;
  select * into existing from public.book_projects b
    where b.subject_person_id=target.id and b.status='active'
    order by case when b.access_status in ('paid','gifted','legacy') then 0 else 1 end,
      b.created_at desc,b.id desc limit 1 for update;
  if existing.id is not null then
    if existing.owner_user_id=actor and existing.access_status not in ('paid','gifted','legacy')
      and existing.onboarding_preferences->>'family_place_person_id'=target.id::text
      then return existing.id; end if;
    raise exception 'この人物のBOOKはすでにあります' using errcode='23505';
  end if;
  select id into question_set_id from public.question_sets
    where code='tateito_yokoito_standard_v2' and is_active
    order by version desc nulls last,created_at desc limit 1;
  if question_set_id is null then raise exception 'BOOKの質問を準備できませんでした'; end if;
  insert into public.book_projects(family_id,owner_user_id,subject_person_id,
    project_type,title,status,base_question_set_id,onboarding_status,onboarding_preferences)
  values(target.family_id,actor,target.id,'koebook',target.display_name||'さんの縦糸横糸',
    'active',question_set_id,'in_progress',jsonb_build_object(
      'family_place_person_id',target.id,'creation_key',input_creation_key,
      'story_subject_mode','family','support_mode','child_led',
      'notification_recipient','manual','household_purchase_approval',approval)) returning id into result;
  return result;
end $function$
;

CREATE OR REPLACE FUNCTION public.family_place_start_paid_book(input_project_id uuid, input_subject_consent_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare actor uuid := auth.uid(); b public.book_projects%rowtype;
  supporter_id uuid; subject_actor uuid; approval family_private.household_invites%rowtype; consent_id uuid;
begin
  if input_subject_consent_confirmed is distinct from true then
    raise exception 'ご本人の同意確認が必要です' using errcode='42501'; end if;
  supporter_id := public.family_place_initialize_paid_book(input_project_id);
  select * into b from public.book_projects where id=input_project_id for update;
  select l.user_id into subject_actor from public.user_person_links l
    where l.person_id=b.subject_person_id and l.role='self' limit 1;
  if subject_actor is not null and subject_actor<>actor then
    select * into approval from family_private.household_invites i
      where i.id::text=b.onboarding_preferences->>'household_purchase_approval'
        and i.person_id=b.subject_person_id and i.family_id=b.family_id and i.issuer_id=actor
        and i.accepted_by=subject_actor and i.accepted_at is not null and i.cancelled_at is null
        and i.start_join is not null for update;
    if approval.id is null then
      raise exception 'ご本人のアカウントによる同意が必要です' using errcode='42501';
    end if;
    if exists(select 1 from public.family_production_consents c where c.project_id=b.id
        and c.supporter_user_id=actor and c.revoked_at is not null and c.revoked_by<>actor) then
      raise exception '制作権限の取消を確認してください' using errcode='42501';
    end if;
    insert into public.family_subject_bindings(person_id,subject_user_id,initiated_by,claimed_at,consent_version,
        progress_enabled,production_mode)
      values(b.subject_person_id,case when approval.start_join then subject_actor else null end,actor,
        case when approval.start_join then now() else null end,'household-invite-v1',true,'supporter')
      on conflict(person_id) do update set
        subject_user_id=excluded.subject_user_id,claimed_at=excluded.claimed_at,consent_version=excluded.consent_version
        where family_subject_bindings.subject_user_id is null and excluded.subject_user_id is not null;
    if approval.start_join then
      update public.project_participants set user_id=subject_actor where book_project_id=b.id
        and person_id=b.subject_person_id and role in ('subject','speaker') and user_id is null;
    end if;
    if not exists(select 1 from public.family_production_consents c where c.project_id=b.id
        and c.supporter_user_id=actor and c.revoked_at is null) then
      insert into public.family_production_consents(project_id,person_id,supporter_id,supporter_user_id,
        confirmed_by,subject_intent_confirmed)
        values(b.id,b.subject_person_id,supporter_id,actor,subject_actor,true) returning id into consent_id;
      insert into public.family_production_events(project_id,person_id,actor_id,supporter_id,consent_id,event)
        values(b.id,b.subject_person_id,subject_actor,supporter_id,consent_id,'consent');
    end if;
    return jsonb_build_object('project_id',b.id,'person_id',b.subject_person_id,
      'production_mode','supporter','subject_joined',approval.start_join);
  end if;
  if subject_actor=actor then
    insert into public.family_subject_bindings(person_id,subject_user_id,initiated_by,
      claimed_at,progress_enabled,production_mode)
    values(b.subject_person_id,actor,actor,now(),true,'self')
    on conflict (person_id) do nothing;
    if not public.family_subject(b.id,actor) then
      raise exception 'ご本人の同意状態を確認できません' using errcode='42501'; end if;
  else
    perform public.family_enable(b.id,true);
    perform public.family_confirm_production_support(b.id,actor,true,'supporter');
  end if;
  return jsonb_build_object('project_id',b.id,'person_id',b.subject_person_id,
    'production_mode',case when subject_actor=actor then 'self' else 'supporter' end);
end $function$
;

commit;

