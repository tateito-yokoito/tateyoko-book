-- Run on an isolated TEST project after the spouse-end migration.
begin;

do $$
declare owner_id uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
  family uuid; anchor uuid; child uuid;
begin
  insert into auth.users(id) values(owner_id),(outsider);
  insert into public.family_place_early_access(user_id) values(owner_id),(outsider);
  insert into public.families(owner_user_id,name) values(owner_id,'配偶者関係検証') returning id into family;
  insert into public.persons(family_id,display_name) values(family,'中心') returning id into anchor;
  insert into public.persons(family_id,display_name) values(family,'子') returning id into child;
  perform set_config('spouse_end_test.sample',jsonb_build_object(
    'owner',owner_id,'outsider',outsider,'family',family,'anchor',anchor,'child',child)::text,true);
end;
$$;

set local role authenticated;

do $$
declare data jsonb:=current_setting('spouse_end_test.sample')::jsonb;
  target_family uuid:=(data->>'family')::uuid;
  anchor uuid:=(data->>'anchor')::uuid;
  first_id uuid; second_id uuid; first_link uuid;
begin
  perform set_config('request.jwt.claim.sub',data->>'owner',true);
  first_id:=public.create_family_tree_person_with_name_details(target_family,'','通常',false,null,null,null,null,
    anchor,'spouse',null,null,null,null);
  second_id:=public.create_family_tree_person_with_spouse_end_reason(target_family,'','死別',false,null,null,null,null,
    anchor,'spouse',null,null,null,null,'widowed');
  select r.id into first_link from public.family_person_relations r
    where r.family_id=target_family and r.person_a_id=least(anchor,first_id) and r.person_b_id=greatest(anchor,first_id);
  assert first_link is not null;
  assert (select spouse_end_reason from public.family_person_relations where id=first_link) is null;
  assert exists(select 1 from public.family_person_relations r
    where r.family_id=target_family and r.person_a_id=least(anchor,second_id)
      and r.person_b_id=greatest(anchor,second_id) and r.spouse_end_reason='widowed');
  update public.family_person_relations set spouse_end_reason='divorced' where id=first_link;
  assert (select spouse_end_reason from public.family_person_relations where id=first_link)='divorced';

  begin
    perform public.create_family_tree_person_with_spouse_end_reason(target_family,'','失敗する行',false,null,null,null,null,
      anchor,'spouse',null,null,null,null,'unknown');
    raise exception 'Invalid end reason accepted';
  exception when invalid_parameter_value then null;
  end;
  assert not exists(select 1 from public.persons p where p.family_id=target_family and p.display_name='失敗する行');

  begin
    insert into public.family_person_relations(family_id,person_a_id,person_b_id,relation_type,spouse_end_reason)
      values(target_family,anchor,(data->>'child')::uuid,'parent_child','widowed');
    raise exception 'Parent link stored a spouse reason';
  exception when check_violation then null;
  end;

  perform set_config('request.jwt.claim.sub',data->>'outsider',true);
  update public.family_person_relations set spouse_end_reason=null where id=first_link;
  assert not found;
  begin
    perform public.create_family_tree_person_with_spouse_end_reason(target_family,'','第三者',false,null,null,null,null,
      anchor,'spouse',null,null,null,null,'widowed');
    raise exception 'Outsider could create a person';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub',data->>'owner',true);
  update public.family_person_relations set spouse_end_reason=null where id=first_link;
  assert found;
  assert (select spouse_end_reason from public.family_person_relations where id=first_link) is null;
end;
$$;
reset role;

select 'passed' as spouse_end_reason_checks;
rollback;
