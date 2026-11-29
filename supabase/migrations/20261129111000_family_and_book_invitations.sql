begin;

-- One link carries multiple grants. Only the digest and the authorized
-- recipient are stored. The existing membership, identity and BOOK roles
-- remain the source of truth after acceptance.
create table family_private.household_invites (
  id uuid primary key default gen_random_uuid(),
  token_hash bytea not null unique,
  family_id uuid not null references public.families(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete cascade,
  issuer_id uuid not null references auth.users(id) on delete cascade,
  recipient_user_id uuid references auth.users(id) on delete cascade,
  email_hash bytea,
  include_family boolean not null,
  books jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  cancelled_at timestamptz,
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete cascade,
  check ((recipient_user_id is null) <> (email_hash is null))
);
alter table family_private.household_invites enable row level security;
revoke all on family_private.household_invites from public, anon, authenticated;
create index household_invites_issuer_created on family_private.household_invites(issuer_id,created_at);
create index household_invites_recipient_family on family_private.household_invites(accepted_by,family_id)
  where include_family and accepted_at is not null;

create function family_private.joined_household(input_family_id uuid, actor uuid)
returns boolean language sql stable security definer set search_path = pg_catalog,public as $$
  select exists (select 1 from public.family_memberships m
    join family_private.household_invites i on i.family_id=m.family_id
      and i.person_id=m.person_id and i.accepted_by=m.user_id
      and i.include_family and i.accepted_at is not null
    where m.family_id=input_family_id and m.user_id=actor and m.status='active');
$$;
revoke all on function family_private.joined_household(uuid,uuid) from public,anon,authenticated;

create function public.can_read_joined_household(input_family_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog,public as $$
  select family_private.joined_household(input_family_id,auth.uid());
$$;
revoke all on function public.can_read_joined_household(uuid) from public,anon;
grant execute on function public.can_read_joined_household(uuid) to authenticated;

create policy joined_household_relations_read on public.family_person_relations
  for select to authenticated using (public.can_read_joined_household(family_id));
create policy joined_household_people_read on public.persons
  for select to authenticated using (public.can_read_joined_household(family_id));

create or replace function public.family_place_access_allowed()
returns boolean language sql stable security definer set search_path = pg_catalog,public as $$
  select auth.uid() is not null and (
    exists (select 1 from public.family_place_early_access a where a.user_id=auth.uid())
    or exists (select 1 from public.family_memberships m where m.user_id=auth.uid() and m.status='active'
      and family_private.joined_household(m.family_id,auth.uid())));
$$;

create function public.list_family_place_households()
returns table (id uuid, name text, can_manage boolean)
language sql stable security definer set search_path = pg_catalog,public as $$
  select f.id,f.name,f.owner_user_id=auth.uid() from public.families f
  where public.family_place_access_allowed()
    and (f.owner_user_id=auth.uid() or family_private.joined_household(f.id,auth.uid()))
  order by (f.owner_user_id=auth.uid()) desc, f.created_at, f.id;
$$;

create function family_private.can_invite_to_book(project uuid, actor uuid)
returns boolean language sql stable security definer set search_path = pg_catalog,public as $$
  select actor is not null and exists (select 1 from public.book_projects p
    where p.id=project and p.status='active' and p.access_status in ('paid','zero_paid','gifted','legacy')
      and not exists (select 1 from public.book_work_manifests w where w.book_project_id=p.id and w.confirmed_at is not null)
      and not exists (select 1 from public.voice_publications w where w.book_project_id=p.id and w.status='published')
      and (p.owner_user_id=actor or exists (select 1 from public.project_supporters s
        where s.book_project_id=p.id and s.supporter_user_id=actor and s.status='active'
          and s.can_build_book and s.meta_json->>'support_role' in ('facilitator','co_manager'))));
$$;
revoke all on function family_private.can_invite_to_book(uuid,uuid) from public,anon,authenticated;

create function public.family_invitation_options(input_family uuid, input_project uuid default null)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog,public as $$
declare actor uuid:=auth.uid(); household public.families%rowtype; family_manager boolean;
begin
  if input_project is not null then
    if not family_private.can_invite_to_book(input_project,actor) then
      raise exception 'このBOOKの招待は作成できません' using errcode='42501';
    end if;
    select p.family_id into input_family from public.book_projects p where p.id=input_project;
  end if;
  select * into household from public.families f where f.id=input_family;
  family_manager:=household.owner_user_id=actor and public.family_place_access_allowed();
  if actor is null or household.id is null or (not family_manager and input_project is null) then
    raise exception 'この家族の招待は作成できません' using errcode='42501';
  end if;
  return jsonb_build_object('family_id',household.id,'family_manager',family_manager,
    'people',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',p.id,'name',p.display_name,
      'linked',exists(select 1 from public.user_person_links l where l.person_id=p.id and l.role='self'),
      'family_joined',exists(select 1 from public.family_memberships m where m.family_id=household.id
        and m.person_id=p.id and m.status='active')
        or exists(select 1 from public.user_person_links l where l.user_id=household.owner_user_id
          and l.person_id=p.id and l.role='self'),
      'is_self',exists(select 1 from public.user_person_links l where l.user_id=actor and l.person_id=p.id and l.role='self')
    ) order by p.created_at,p.id),'[]'::jsonb)
    from public.persons p where p.family_id=household.id),
    'books',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',b.id,'title',b.title,'subject_person_id',b.subject_person_id,
      'subject_joined',exists(select 1 from public.family_subject_bindings s
        where s.person_id=b.subject_person_id and s.subject_user_id is not null)
        or exists(select 1 from public.user_person_links l where l.person_id=b.subject_person_id
          and l.role='self' and l.user_id=b.owner_user_id),
      'roles',(select coalesce(jsonb_object_agg(s.supporter_person_id,
         case s.meta_json->>'support_role' when 'co_manager' then '共同管理者'
           when 'facilitator' then '制作管理者' else 'サポーター' end),'{}'::jsonb)
        from public.project_supporters s where s.book_project_id=b.id
          and s.status='active' and s.supporter_person_id is not null),
      'owner_person_id',(select l.person_id from public.user_person_links l join public.persons p on p.id=l.person_id
        where l.user_id=b.owner_user_id and l.role='self' and p.family_id=b.family_id order by l.created_at,l.id limit 1)
    ) order by b.created_at,b.id),'[]'::jsonb)
    from public.book_projects b where b.family_id=household.id
      and (family_manager or b.id=input_project)
      and family_private.can_invite_to_book(b.id,actor)));
end;
$$;

create function public.issue_family_invitation(input_person uuid, input_include_family boolean,
  input_books jsonb, input_email text default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog,public as $$
declare actor uuid:=auth.uid(); target public.persons%rowtype; item record;
  linked uuid; linked_count integer; email text; digest bytea; token text; invitation family_private.household_invites%rowtype;
begin
  if actor is null or input_include_family is null or jsonb_typeof(input_books) is distinct from 'array'
    or jsonb_array_length(input_books)>20 or (not input_include_family and jsonb_array_length(input_books)=0) then
    raise exception '招待内容を確認してください' using errcode='22023';
  end if;
  select * into target from public.persons where id=input_person for update;
  if target.id is null or (input_include_family and not exists(select 1 from public.families f
    where f.id=target.family_id and f.owner_user_id=actor and public.family_place_access_allowed())) then
    raise exception 'この人物の招待を作成できません' using errcode='42501';
  end if;
  if jsonb_array_length(input_books)<>(select count(distinct x.project_id)
      from jsonb_to_recordset(input_books) as x(project_id uuid, role text)) then
    raise exception 'BOOKの選択を確認してください' using errcode='22023';
  end if;
  for item in select * from jsonb_to_recordset(input_books) as x(project_id uuid,role text) loop
    if item.role is null or item.role not in ('subject','co_manager','supporter')
      or not family_private.can_invite_to_book(item.project_id,actor)
      or not exists(select 1 from public.book_projects p where p.id=item.project_id
        and p.family_id=target.family_id and (p.subject_person_id=target.id)=(item.role='subject')) then
      raise exception 'このBOOKの招待を作成できません' using errcode='42501';
    end if;
  end loop;
  select count(distinct l.user_id) into linked_count from public.user_person_links l
    where l.person_id=target.id and l.role='self';
  select l.user_id into linked from public.user_person_links l
    where l.person_id=target.id and l.role='self' order by l.created_at,l.id limit 1;
  if linked_count>1 or linked=actor then
    raise exception '招待先の本人情報を確認してください' using errcode='42501';
  end if;
  if linked is null then
    email:=lower(btrim(coalesce(input_email,'')));
    if length(email)>254 or email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
      raise exception '招待する方のメールアドレスを入力してください' using errcode='22023';
    end if;
    digest:=extensions.hmac(convert_to(email,'UTF8'),(select value from family_private.secret),'sha256');
  end if;
  if (select count(*) from family_private.household_invites i where i.issuer_id=actor
      and i.created_at>now()-interval '15 minutes')>=20 then
    raise exception '時間をおいてから招待を作成してください' using errcode='22023';
  end if;
  token:=encode(extensions.gen_random_bytes(32),'hex');
  insert into family_private.household_invites
    (token_hash,family_id,person_id,issuer_id,recipient_user_id,email_hash,include_family,books)
    values(extensions.digest(token,'sha256'),target.family_id,target.id,actor,linked,digest,input_include_family,input_books)
    returning * into invitation;
  return jsonb_build_object('id',invitation.id,'token',token,'expires_at',invitation.expires_at);
end;
$$;

create function family_private.household_recipient_matches(inv family_private.household_invites, actor uuid)
returns boolean language sql stable security definer set search_path = pg_catalog,public as $$
  select actor is not null and actor<>inv.issuer_id and (
    inv.recipient_user_id=actor or (inv.recipient_user_id is null and exists (
      select 1 from auth.users u where u.id=actor and u.email_confirmed_at is not null
        and extensions.hmac(convert_to(lower(btrim(u.email)),'UTF8'),
          (select value from family_private.secret),'sha256')=inv.email_hash)));
$$;
revoke all on function family_private.household_recipient_matches(family_private.household_invites,uuid)
  from public,anon,authenticated;

create function public.preview_family_invitation(input_token text)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog,public as $$
declare inv family_private.household_invites%rowtype;
begin
  if input_token !~ '^[a-f0-9]{64}$' then return null; end if;
  select * into inv from family_private.household_invites where token_hash=extensions.digest(input_token,'sha256');
  if inv.id is null or inv.cancelled_at is not null or inv.expires_at<=now()
    or not coalesce(family_private.household_recipient_matches(inv,auth.uid()),false) then return null; end if;
  return jsonb_build_object('person_name',(select display_name from public.persons where id=inv.person_id),
    'include_family',inv.include_family,'accepted',inv.accepted_at is not null,
    'books',(select coalesce(jsonb_agg(jsonb_build_object('title',p.title,'role',x.role)
      order by case when x.role='subject' then 0 else 1 end,p.created_at,p.id),'[]'::jsonb)
      from jsonb_to_recordset(inv.books) x(project_id uuid,role text)
      join public.book_projects p on p.id=x.project_id));
end;
$$;

create function public.accept_family_invitation(input_token text, input_consent boolean)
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
    return jsonb_build_object('family_id',inv.family_id,'person_id',inv.person_id,'books',inv.books,'include_family',inv.include_family);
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
  return jsonb_build_object('family_id',inv.family_id,'person_id',inv.person_id,'books',inv.books,'include_family',inv.include_family);
end;
$$;

create function public.list_issued_family_invitations(input_family uuid)
returns table(id uuid, person_name text, expires_at timestamptz)
language sql stable security definer set search_path = pg_catalog,public as $$
  select i.id,p.display_name,i.expires_at from family_private.household_invites i
  join public.persons p on p.id=i.person_id
  where i.family_id=input_family and i.issuer_id=auth.uid()
    and i.cancelled_at is null and i.accepted_at is null and i.expires_at>now()
  order by i.created_at desc;
$$;

create function public.cancel_family_invitation(input_invitation uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog,public as $$
begin
  update family_private.household_invites set cancelled_at=now()
    where id=input_invitation and accepted_at is null and cancelled_at is null and issuer_id=auth.uid();
  return found;
end;
$$;

revoke all on function public.list_family_place_households(),public.family_invitation_options(uuid,uuid),
  public.issue_family_invitation(uuid,boolean,jsonb,text),public.preview_family_invitation(text),
  public.accept_family_invitation(text,boolean),public.list_issued_family_invitations(uuid),
  public.cancel_family_invitation(uuid) from public,anon;
grant execute on function public.list_family_place_households(),public.family_invitation_options(uuid,uuid),
  public.issue_family_invitation(uuid,boolean,jsonb,text),public.preview_family_invitation(text),
  public.accept_family_invitation(text,boolean),public.list_issued_family_invitations(uuid),
  public.cancel_family_invitation(uuid) to authenticated;


-- Collaborators receive the existing BOOK production capabilities for this
-- project only. Separate subject/owner and private-story checks still apply.
create function public.family_household_producer(input_project uuid, actor uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select actor is not null and exists (select 1 from public.book_projects p
    where p.id=input_project and p.status='active' and (
      exists(select 1 from public.project_supporters s where s.book_project_id=p.id
         and s.supporter_user_id=actor and s.status='active' and s.can_operate_recording
         and s.meta_json->>'source'='household_role_link')
      or (p.owner_user_id=actor and exists (
        select 1 from public.project_participants a join public.family_subject_bindings s
          on s.person_id=a.person_id and s.subject_user_id=a.user_id
        where a.book_project_id=p.id and a.role='subject' and a.person_id=p.subject_person_id
          and s.consent_version='household-invite-v1'
      ))
    ));
$$;
revoke all on function public.family_household_producer(uuid,uuid) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.family_production_supporter(p uuid, u uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select (public.family_household_producer(p,u) or (family_release_actor_allowed(p,u) and exists(select 1 from family_production_consents c
 join project_supporters s on s.id=c.supporter_id and s.book_project_id=c.project_id and s.supporter_user_id=c.supporter_user_id
 join book_projects b on b.id=c.project_id and b.subject_person_id=c.person_id
 where c.project_id=p and c.supporter_user_id=u and c.revoked_at is null and s.status='active' and s.can_operate_recording)))
$function$
;

CREATE OR REPLACE FUNCTION public.family_subject(p uuid, u uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select exists(select 1 from book_projects b join family_subject_bindings s on s.person_id=b.subject_person_id where b.id=p and s.subject_user_id=u
   and (s.consent_version is distinct from 'household-invite-v1' or exists (
     select 1 from public.project_participants participant where participant.book_project_id=b.id
       and participant.user_id=u and participant.person_id=b.subject_person_id
       and participant.role='subject' and participant.invite_status='active'))) $function$
;

CREATE OR REPLACE FUNCTION public.book_role_is_helper(input_project_id uuid, input_actor_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
  select input_actor_id is not null
    and exists (select 1 from public.project_supporters ps
      where ps.book_project_id=input_project_id
        and ps.supporter_user_id=input_actor_id and ps.status='active'
        and coalesce(ps.meta_json->>'support_role','helper') not in ('facilitator','co_manager'))
    and not exists (select 1 from public.book_projects bp
      where bp.id=input_project_id and bp.owner_user_id=input_actor_id)
    and not coalesce(public.family_subject(input_project_id,input_actor_id),false)
    and (not coalesce(public.family_creator(input_project_id,input_actor_id),false)
      or exists (select 1 from public.project_supporters ps
        where ps.book_project_id=input_project_id and ps.supporter_user_id=input_actor_id
          and ps.status='active' and ps.meta_json->>'source'='household_role_link'
          and ps.meta_json->>'support_role'='helper'))
    and not coalesce(public.is_project_co_manager(input_project_id,input_actor_id),false);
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
      and (not coalesce(x.answer_personal_only,false) or public.family_subject(x.book_project_id,u))
      and public.person_story_linked_answer_readable(x.id)
      and
      (public.family_creator(x.book_project_id,u)
        or (x.access_override<>'private_forever'
          and public.shared_story_recipient_can_view(x.book_project_id))));
$function$
;

CREATE OR REPLACE FUNCTION public.family_workspace(p uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$ declare b book_projects%rowtype; s family_subject_bindings%rowtype; own boolean; progress boolean;
begin
 select * into b from book_projects where id=p;
 select * into s from family_subject_bindings where person_id=b.subject_person_id;
 own:=family_subject(p); progress:=family_creator(p) or (s.progress_enabled and family_supporter(p));
 if s.person_id is null or auth.uid() is null or not (own or family_supporter(p)) then raise exception 'Forbidden' using errcode='42501'; end if;
 return jsonb_build_object('project_id',p,'person_id',b.subject_person_id,'name',(select display_name from persons where id=b.subject_person_id),
 'role',case when own then 'subject' else 'supporter' end,'can_produce',family_creator(p),'production_mode',s.production_mode,'connected',s.claimed_at is not null,'progress_enabled',s.progress_enabled,
 'can_invite',family_private.can_invite_to_book(p,auth.uid()),
 'answered',case when progress then (select count(distinct user_question_id) from answers where book_project_id=p and public.family_answer_visible(id)) else null end,
 'last_saved_at',case when progress then (select max(created_at) from answers where book_project_id=p and public.family_answer_visible(id)) else null end,
 'questions',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'text',question_text_snapshot,'sequence_order',sequence_order,'available',family_question_allowed(id),'answered',case when progress then exists(select 1 from public.answers visible
     where visible.user_question_id=user_questions.id and public.family_answer_visible(visible.id)) else null end) order by sequence_order),'[]') from user_questions where book_project_id=p and is_active and (family_creator(p) or (custom_question_text is null and coalesce(meta_json->>'is_custom','false')<>'true'))),
 'answers',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'question_id',a.user_question_id,'text',coalesce(a.transcript_edited,a.transcript_raw,''),'private',a.access_override='private_forever','created_at',a.created_at,
 'media',(select coalesce(jsonb_agg(jsonb_build_object('kind',m.asset_type,'path',m.storage_path)),'[]') from media_assets m where m.answer_id=a.id)) order by a.created_at),'[]') from answers a where a.book_project_id=p and family_answer_visible(a.id)),
 'photos',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'path',path,'created_at',created_at) order by created_at),'[]') from family_uploads where project_id=p and kind='photo' and committed_at is not null and (public.family_subject(p) or actor_id=auth.uid())));
end $function$
;

CREATE OR REPLACE FUNCTION public.family_free_story_can_read(input_story_id uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
  select public.family_place_access_allowed() and exists (
    select 1 from public.family_free_stories s
    join public.families f on f.id=s.family_id
    join public.persons p on p.id=s.person_id and p.family_id=s.family_id
    where s.id=input_story_id and (
      (s.visibility='private' and public.family_ring_is_self(s.person_id))
      or (s.visibility='family' and (
        f.owner_user_id=auth.uid()
        or public.family_ring_is_self(s.person_id)
        or public.person_story_co_manager_allowed(s.person_id)))
    ));
$function$
;

CREATE OR REPLACE FUNCTION public.get_supported_book_purchase_context(input_book_project_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  target_project public.book_projects%rowtype;
begin
  if auth.uid() is null
    or public.can_manage_book_cover(input_book_project_id) is distinct from true
    or public.experience_data_allowed(input_book_project_id, false) is distinct from true then
    raise exception 'この作品のBOOKを開けません' using errcode = '42501';
  end if;

  select * into target_project from public.book_projects
  where id = input_book_project_id and status = 'active';
  if not found then
    raise exception '作品が見つかりません' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'purchased_edition_v2', to_jsonb(target_project)->>'purchased_edition_v2',
    'production_method_v2', to_jsonb(target_project)->>'production_method_v2',
    'access_status', target_project.access_status,
    'ordered_standard_extra_copy_count', target_project.ordered_standard_extra_copy_count,
    'ordered_premium_copy_count', target_project.ordered_premium_copy_count,
    'gift_package_purchased', target_project.gift_package_purchased,
    'may_pay_for_book', not public.book_completion_supporter_only(input_book_project_id,auth.uid()),
    'can_finalize_book', public.can_manage_book_cover(input_book_project_id)
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.family_supporter(p uuid, u uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select (family_release_actor_allowed(p,u) or public.family_household_producer(p,u)) and exists(select 1 from project_supporters s
 where s.book_project_id=p and s.supporter_user_id=u and s.status='active' and s.can_operate_recording
 and (not exists(select 1 from family_production_consents c where c.project_id=p and c.supporter_user_id=u and c.revoked_at is not null and c.revoked_by<>u)
 or exists(select 1 from family_production_consents c where c.project_id=p and c.supporter_user_id=u and c.revoked_at is null and c.supporter_id=s.id)))
$function$
;

commit;
