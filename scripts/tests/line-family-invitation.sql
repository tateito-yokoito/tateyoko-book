-- Run only against an isolated project with the household LINE migration.
begin;

do $$
declare
  issuer uuid:=gen_random_uuid();
  recipient uuid:=gen_random_uuid();
  other_line_user uuid:=gen_random_uuid();
  email_user uuid:=gen_random_uuid();
  family uuid;
  person uuid;
  no_birth_date uuid;
  email_person uuid;
  book uuid;
  email text:=gen_random_uuid()::text || '@example.test';
begin
  insert into auth.users(id,email,email_confirmed_at)
    values(issuer,null,null),(recipient,null,null),(other_line_user,null,null),(email_user,email,now());
  insert into auth.identities(provider_id,user_id,identity_data,provider)
    values(recipient::text,recipient,jsonb_build_object('sub',recipient),'custom:line'),
          (other_line_user::text,other_line_user,jsonb_build_object('sub',other_line_user),'custom:line');
  insert into public.family_place_early_access(user_id) values(issuer);
  insert into public.families(owner_user_id,name) values(issuer,'LINE招待検証') returning id into family;
  insert into public.persons(family_id,display_name,birth_year,birth_month,birth_day)
    values(family,'LINE本人',1950,4,7) returning id into person;
  insert into public.persons(family_id,display_name,birth_year)
    values(family,'LINEコード検証',1950) returning id into no_birth_date;
  insert into public.persons(family_id,display_name)
    values(family,'メール招待検証') returning id into email_person;
  insert into public.book_projects(family_id,owner_user_id,subject_person_id,title,status,access_status,project_type)
    values(family,issuer,person,'LINE招待検証BOOK','active','paid','koebook') returning id into book;
  perform set_config('line_invite_test.data',jsonb_build_object(
    'issuer',issuer,'recipient',recipient,'other_line_user',other_line_user,'email_user',email_user,
    'family',family,'person',person,'no_birth_date',no_birth_date,'email_person',email_person,'book',book,'email',email
  )::text,true);
end;
$$;

set local role authenticated;

do $$
declare
  sample jsonb:=current_setting('line_invite_test.data')::jsonb;
  family uuid:=(sample->>'family')::uuid;
  person uuid:=(sample->>'person')::uuid;
  no_birth_date uuid:=(sample->>'no_birth_date')::uuid;
  invite jsonb; code_invite jsonb; email_invite jsonb; cancelled jsonb; expires jsonb;
  token text; code text; result jsonb;
begin
  perform set_config('request.jwt.claim.sub',sample->>'issuer',true);
  invite:=public.issue_line_family_invitation(person,true,jsonb_build_array(
    jsonb_build_object('project_id',sample->>'book','role','subject')));
  code_invite:=public.issue_line_family_invitation(no_birth_date,true,'[]');
  cancelled:=public.issue_line_family_invitation(no_birth_date,true,'[]');
  expires:=public.issue_line_family_invitation(no_birth_date,true,'[]');
  perform set_config('line_invite_test.expiring',expires::text,true);
  assert public.cancel_family_invitation((cancelled->>'id')::uuid);
  email_invite:=public.issue_family_invitation((sample->>'email_person')::uuid,true,'[]',sample->>'email');
  assert invite->>'line_verification'='birth_date' and invite->>'line_code' is null;
  assert code_invite->>'line_verification'='code' and code_invite->>'line_code' ~ '^[0-9]{8}$';
  token:=invite->>'token';
  code:=code_invite->>'line_code';
  assert public.line_family_invitation_status(token)->>'state'='unavailable';

  perform set_config('request.jwt.claim.sub',sample->>'email_user',true);
  assert public.line_family_invitation_status(token)->>'state'='line_required';
  assert public.verify_line_family_invitation(token,'19500407')='unavailable';
  assert public.preview_family_invitation(email_invite->>'token')->>'person_name'='メール招待検証';

  perform set_config('request.jwt.claim.sub',sample->>'recipient',true);
  assert public.line_family_invitation_status(token)->>'state'='birth_date';
  assert public.preview_family_invitation(token) is null;
  assert not public.can_read_joined_household(family);
  begin
    perform public.accept_family_invitation(token,true);
    raise exception 'Acceptance before LINE verification must be rejected';
  exception when insufficient_privilege then null;
  end;
  assert public.verify_line_family_invitation(token,'19500408')='mismatch';
  assert public.verify_line_family_invitation(token,'19500407')='verified';
  assert public.line_family_invitation_status(token)->>'state'='verified';
  assert public.preview_family_invitation(token)->>'person_name'='LINE本人';
  assert not public.can_read_joined_household(family);

  perform set_config('request.jwt.claim.sub',sample->>'other_line_user',true);
  assert public.line_family_invitation_status(token)->>'state'='unavailable';
  assert public.verify_line_family_invitation(token,'19500407')='unavailable';
  assert public.preview_family_invitation(token) is null;
  assert public.verify_line_family_invitation(cancelled->>'token',code)='unavailable';

  perform set_config('request.jwt.claim.sub',sample->>'recipient',true);
  result:=public.accept_family_invitation(token,true);
  assert result->>'person_id'=sample->>'person';
  assert result->'books'->0->>'role'='subject';
  assert public.accept_family_invitation(token,true)=result;
  assert public.can_read_joined_household(family);

  perform set_config('request.jwt.claim.sub',sample->>'other_line_user',true);
  assert public.line_family_invitation_status(code_invite->>'token')->>'state'='code';
  assert public.verify_line_family_invitation(code_invite->>'token',code)='verified';
  assert public.preview_family_invitation(code_invite->>'token')->>'person_name'='LINEコード検証';

  perform set_config('request.jwt.claim.sub',sample->>'issuer',true);
  code_invite:=public.issue_line_family_invitation(no_birth_date,true,'[]');
  token:=code_invite->>'token';
  code:=code_invite->>'line_code';
  perform set_config('request.jwt.claim.sub',sample->>'other_line_user',true);
  for i in 1..5 loop
    assert public.verify_line_family_invitation(token,case when code='00000000' then '00000001' else '00000000' end)='mismatch';
  end loop;
  assert public.verify_line_family_invitation(token,code)='limited';
end;
$$;

reset role;

update family_private.household_invites set expires_at=now()-interval '1 day'
  where id=(current_setting('line_invite_test.expiring')::jsonb->>'id')::uuid;

set local role authenticated;
do $$
declare expires jsonb:=current_setting('line_invite_test.expiring')::jsonb;
begin
  perform set_config('request.jwt.claim.sub',
    current_setting('line_invite_test.data')::jsonb->>'other_line_user',true);
  assert public.line_family_invitation_status(expires->>'token')->>'state'='unavailable';
  assert public.verify_line_family_invitation(expires->>'token',expires->>'line_code')='unavailable';
end;
$$;
reset role;

select 'passed' as isolated_line_invitation_flow;
rollback;
