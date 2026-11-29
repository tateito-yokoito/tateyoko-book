begin;

-- TEST target: tateito-yokoito-test / zpswxefgfabzvxdbtyvq.
-- Existing invitations keep their account or confirmed-email verification.
alter table family_private.household_invites
  add column line_verification text,
  add column line_challenge_hash bytea,
  add column line_recipient_subject text,
  add column line_failed_attempts integer not null default 0,
  add column line_failed_since timestamptz,
  drop constraint household_invites_check,
  add constraint household_invites_recipient_check check (
    (line_verification is null and line_challenge_hash is null and line_recipient_subject is null
      and ((recipient_user_id is null) <> (email_hash is null)))
    or (line_verification is not null and line_verification in ('birth_date','code')
      and line_challenge_hash is not null and email_hash is null and start_join is null
      and (recipient_user_id is null) = (line_recipient_subject is null))
  );

create function family_private.household_line_subject(actor uuid)
returns text language sql stable security definer set search_path=pg_catalog as $$
  select i.provider_id from auth.identities i join auth.users u on u.id=i.user_id
  where i.user_id=actor and i.provider='custom:line' and not u.is_anonymous
  order by i.created_at,i.id limit 1;
$$;
revoke all on function family_private.household_line_subject(uuid) from public,anon,authenticated;

create function family_private.issue_household_invitation(input_person uuid, input_include_family boolean,
  input_books jsonb, input_email text, verify_by_line boolean)
returns jsonb language plpgsql security definer set search_path = pg_catalog,public as $$
declare actor uuid:=auth.uid(); target public.persons%rowtype; item record;
  linked uuid; linked_count integer; email text; digest bytea; token text;
  verification text; challenge text; invitation family_private.household_invites%rowtype;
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
$$;

revoke all on function family_private.issue_household_invitation(uuid,boolean,jsonb,text,boolean)
  from public,anon,authenticated;

create or replace function public.issue_family_invitation(input_person uuid, input_include_family boolean,
  input_books jsonb, input_email text default null)
returns jsonb language sql security definer set search_path=pg_catalog as $$
  select family_private.issue_household_invitation(input_person,input_include_family,input_books,input_email,false);
$$;

create function public.issue_line_family_invitation(input_person uuid, input_include_family boolean,input_books jsonb)
returns jsonb language sql security definer set search_path=pg_catalog as $$
  select family_private.issue_household_invitation(input_person,input_include_family,input_books,null,true);
$$;

create or replace function family_private.household_recipient_matches(inv family_private.household_invites, actor uuid)
returns boolean language sql stable security definer set search_path = pg_catalog,public as $$
  select actor is not null and actor<>inv.issuer_id and (
    case when inv.line_verification is not null then inv.recipient_user_id=actor
      and inv.line_recipient_subject=family_private.household_line_subject(actor)
    else inv.recipient_user_id=actor or (inv.recipient_user_id is null and exists (
      select 1 from auth.users u where u.id=actor and u.email_confirmed_at is not null
        and extensions.hmac(convert_to(lower(btrim(u.email)),'UTF8'),
          (select value from family_private.secret),'sha256')=inv.email_hash)) end);
$$;
revoke all on function family_private.household_recipient_matches(family_private.household_invites,uuid)
  from public,anon,authenticated;

create function public.line_family_invitation_status(input_token text)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor uuid:=auth.uid(); inv family_private.household_invites%rowtype;
begin
  if actor is null or input_token is null or input_token !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('state','unavailable');
  end if;
  select * into inv from family_private.household_invites where token_hash=extensions.digest(input_token,'sha256');
  if inv.line_verification is null or inv.issuer_id=actor or inv.cancelled_at is not null
    or inv.expires_at<=now() or (inv.recipient_user_id is not null and inv.recipient_user_id<>actor) then
    return jsonb_build_object('state','unavailable');
  end if;
  if family_private.household_line_subject(actor) is null then
    return jsonb_build_object('state','line_required');
  end if;
  if inv.recipient_user_id is not null then
    return jsonb_build_object('state',case when family_private.household_recipient_matches(inv,actor)
      then 'verified' else 'unavailable' end);
  end if;
  return jsonb_build_object('state',inv.line_verification);
end;
$$;

-- Successful verification binds the link to this LINE account. Membership and
-- BOOK rights still require the normal, separate acceptance transaction.
create function public.verify_line_family_invitation(input_token text,input_answer text)
returns text language plpgsql security definer set search_path=pg_catalog as $$
declare actor uuid:=auth.uid(); inv family_private.household_invites%rowtype;
  line_subject text; recent_attempts integer;
begin
  if actor is null or input_token is null or input_token !~ '^[a-f0-9]{64}$'
    or input_answer is null or input_answer !~ '^[0-9]{8}$' then return 'unavailable'; end if;
  select * into inv from family_private.household_invites where token_hash=extensions.digest(input_token,'sha256') for update;
  if inv.line_verification is null or inv.issuer_id=actor or inv.cancelled_at is not null or inv.expires_at<=now()
    then return 'unavailable'; end if;
  line_subject:=family_private.household_line_subject(actor);
  if line_subject is null then return 'unavailable'; end if;
  if inv.recipient_user_id is not null then
    if family_private.household_recipient_matches(inv,actor) then return 'verified'; end if;
    return 'unavailable';
  end if;
  recent_attempts:=case when inv.line_failed_since>now()-interval '15 minutes' then inv.line_failed_attempts else 0 end;
  if recent_attempts>=5 then return 'limited'; end if;
  if inv.line_challenge_hash<>extensions.hmac(convert_to(input_token||':'||input_answer,'UTF8'),
      (select value from family_private.secret),'sha256') then
    update family_private.household_invites set line_failed_attempts=recent_attempts+1,
      line_failed_since=case when recent_attempts=0 then now() else inv.line_failed_since end where id=inv.id;
    return 'mismatch';
  end if;

  perform 1 from auth.users where id=actor for update;
  perform 1 from public.persons where id=inv.person_id and family_id=inv.family_id for update;
  if not found or exists(select 1 from public.user_person_links l join public.persons p on p.id=l.person_id
    where l.role='self' and ((l.person_id=inv.person_id and l.user_id<>actor)
      or (l.user_id=actor and p.family_id=inv.family_id and l.person_id<>inv.person_id))) then
    return 'unavailable';
  end if;
  update family_private.household_invites set recipient_user_id=actor,line_recipient_subject=line_subject
    where id=inv.id;
  return 'verified';
end;
$$;

revoke all on function public.issue_line_family_invitation(uuid,boolean,jsonb),
  public.line_family_invitation_status(text),public.verify_line_family_invitation(text,text)
  from public,anon;
grant execute on function public.issue_line_family_invitation(uuid,boolean,jsonb),
  public.line_family_invitation_status(text),public.verify_line_family_invitation(text,text)
  to authenticated;

commit;
