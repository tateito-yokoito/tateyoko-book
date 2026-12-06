begin;

create function family_private.household_branch_people(input_tree uuid,input_actor uuid)
returns table(person_id uuid, is_self boolean) language sql stable set search_path='' as $$
  with self as (
    select p.id from public.user_person_links l
    join public.persons p on p.id=l.person_id and p.family_id=input_tree
    where l.user_id=input_actor and l.role='self'
      and family_private.tree_member(input_tree,input_actor)
      and not exists(select from family_private.person_dispositions d where d.person_id=p.id)
    order by l.created_at,l.id limit 1
  ), parents as (
    select r.person_a_id as id from public.family_person_relations r join self on self.id=r.person_b_id
    where r.family_id=input_tree and r.relation_type='parent_child' and r.archived_at is null
  ), candidates as (
    select id from self union select id from parents
    union select r.person_b_id from public.family_person_relations r
      join parents on parents.id=r.person_a_id
      where r.family_id=input_tree and r.relation_type='parent_child' and r.archived_at is null
  )
  select p.id,exists(select from self where self.id=p.id)
  from candidates c join public.persons p on p.id=c.id and p.family_id=input_tree
  where not exists(select from family_private.person_dispositions d where d.person_id=p.id);
$$;

create function family_private.can_issue_tree_invite(input_tree uuid,input_actor uuid,input_person uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select from auth.users u where u.id=input_actor and not u.is_anonymous)
    and (exists(select from public.families f where f.id=input_tree and f.owner_user_id=input_actor)
      or exists(select from family_private.household_branch_people(input_tree,input_actor) b
        where b.person_id=input_person and not b.is_self));
$$;

CREATE OR REPLACE FUNCTION family_private.issue_household_invitation(input_person uuid, input_include_family boolean, input_books jsonb, input_email text, verify_by_line boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare actor uuid:=auth.uid(); target public.persons%rowtype; item record;
  linked uuid; linked_count integer; email text; digest bytea; token text;
  verification text; challenge text; invitation family_private.household_invites%rowtype;
begin
  if actor is null or input_include_family is null or jsonb_typeof(input_books) is distinct from 'array'
    or jsonb_array_length(input_books)>20 or (not input_include_family and jsonb_array_length(input_books)=0) then
    raise exception '招待内容を確認してください' using errcode='22023';
  end if;
  select * into target from public.persons where id=input_person for update;
  if target.id is null or (input_include_family and (not public.family_place_access_allowed()
    or not family_private.can_issue_tree_invite(target.family_id,actor,target.id))) then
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
  if verify_by_line and linked is not null then
    raise exception '本人のアカウントが紐づいています。通常の招待で送ってください' using errcode='22023';
  end if;
  if linked is null and not verify_by_line then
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
  if verify_by_line then
    if target.birth_year between 1 and 9999 and target.birth_month between 1 and 12
      and target.birth_day between 1 and 31 then
      verification:='birth_date';
      challenge:=lpad(target.birth_year::text,4,'0') || lpad(target.birth_month::text,2,'0') || lpad(target.birth_day::text,2,'0');
    else
      verification:='code';
      challenge:=lpad(((('x'||encode(extensions.gen_random_bytes(4),'hex'))::bit(32)::bigint)
        % 100000000)::text,8,'0');
    end if;
  end if;
  insert into family_private.household_invites
    (token_hash,family_id,person_id,issuer_id,recipient_user_id,email_hash,include_family,books,
      line_verification,line_challenge_hash)
    values(extensions.digest(token,'sha256'),target.family_id,target.id,actor,linked,digest,input_include_family,input_books,
      verification,extensions.hmac(convert_to(token||':'||challenge,'UTF8'),(select value from family_private.secret),'sha256'))
    returning * into invitation;
  return jsonb_build_object('id',invitation.id,'token',token,'expires_at',invitation.expires_at,
    'line_verification',verification,'line_code',case when verification='code' then challenge end);
end;
$function$;
CREATE OR REPLACE FUNCTION public.accept_family_invitation(input_token text, input_consent boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
    or (inv.include_family and not family_private.can_issue_tree_invite(inv.family_id,inv.issuer_id,target.id)) then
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
$function$;

create function public.family_branch_invitation_options(input_family uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('family_id',input_family,'family_manager',
    exists(select from public.families f where f.id=input_family and f.owner_user_id=auth.uid()),
    'people',coalesce((select jsonb_agg(jsonb_build_object(
      'id',p.id,'name',p.display_name,'linked',l.user_id is not null,
      'family_joined',coalesce(family_private.tree_member(input_family,l.user_id),false),
      'is_self',l.user_id is not distinct from auth.uid(),
      'can_invite_tree',family_private.can_issue_tree_invite(input_family,auth.uid(),p.id),
      'branch_candidate',branch.person_id is not null,
      'branch_self',coalesce(branch.is_self,false)
    ) order by p.created_at,p.id)
    from public.persons p
    left join lateral (
      select link.user_id from public.user_person_links link where link.person_id=p.id and link.role='self'
      order by link.created_at,link.id limit 1
    ) l on true
    left join family_private.household_branch_people(input_family,auth.uid()) branch on branch.person_id=p.id
    where p.family_id=input_family and public.family_tree_person_visible(p.id)
      and (family_private.can_issue_tree_invite(input_family,auth.uid(),p.id)
        or (l.user_id is not null and family_private.tree_member(input_family,l.user_id)))
  ),'[]'::jsonb))
  where public.family_place_access_allowed() and family_private.tree_member(input_family,auth.uid());
$$;

create function public.issue_family_branch_invitation(
  input_person uuid,input_name text,input_people uuid[],input_include_family boolean,input_email text,input_line boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare tree uuid; new_group uuid; actor uuid := auth.uid();
begin
  select p.family_id into tree from public.persons p where p.id=input_person;
  if actor is null or not public.family_place_access_allowed()
    or not public.family_tree_person_visible(input_person)
    or not exists(select from family_private.household_branch_people(tree,actor) b where b.person_id=input_person and not b.is_self)
    or exists(select from unnest(input_people) id where not exists(
      select from family_private.household_branch_people(tree,actor) b
      where b.person_id=id and public.family_tree_person_visible(b.person_id)
    )) then raise exception '招待する家族を確認してください' using errcode='42501'; end if;

  perform pg_advisory_xact_lock(hashtextextended('household-branch:'||tree::text||':'||actor::text,0));
  if exists(select from family_private.sharing_groups g where g.family_id=tree and g.created_by=actor
    and g.name=btrim(input_name)) then raise exception '同じ名前のグループがすでにあります。既存のグループを選んでください。'; end if;
  new_group := family_private.create_sharing_group(tree,input_name,false);
  insert into family_private.sharing_group_display_people(group_id,person_id)
  select new_group,person_id from (
    select b.person_id from family_private.household_branch_people(tree,actor) b where b.is_self
    union select input_person
    union select unnest(input_people)
  ) people;
  return public.issue_family_group_invitation(input_person,input_include_family,'[]',input_email,input_line,array[new_group]);
end;
$$;

-- Person placement and authenticated access come together only on acceptance.
create function family_private.place_accepted_invited_group_person() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into family_private.sharing_group_display_people(group_id,person_id)
    select ig.group_id,new.person_id from family_private.invited_groups ig where ig.invitation_id=new.id
  on conflict do nothing;
  return new;
end;
$$;
create trigger place_accepted_invited_group_person after update of accepted_at on family_private.household_invites
for each row when (old.accepted_at is null and new.accepted_at is not null)
execute function family_private.place_accepted_invited_group_person();

revoke all on function family_private.household_branch_people(uuid,uuid), family_private.can_issue_tree_invite(uuid,uuid,uuid),
 family_private.place_accepted_invited_group_person(),public.family_branch_invitation_options(uuid),
 public.issue_family_branch_invitation(uuid,text,uuid[],boolean,text,boolean) from public,anon,authenticated;
grant execute on function public.family_branch_invitation_options(uuid),public.issue_family_branch_invitation(uuid,text,uuid[],boolean,text,boolean)
to authenticated;

commit;
