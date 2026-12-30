begin;
select public.require_commerce_mode('test');
do $test$
declare
  actor uuid:=gen_random_uuid();
  guest uuid:=gen_random_uuid();
  tree uuid:=gen_random_uuid();
  subject uuid:=gen_random_uuid();
  relative uuid:=gen_random_uuid();
  grp uuid;
  area jsonb;
begin
  insert into auth.users(id,email) select id,id||'@example.invalid' from unnest(array[actor,guest]) id;
  insert into public.profiles(id,email,name) select id,id||'@example.invalid','テスト' from unnest(array[actor,guest]) id on conflict do nothing;
  insert into public.families(id,name,owner_user_id) values(tree,'テスト',actor);
  insert into public.persons(id,family_id,display_name) values(subject,tree,'本人'),(relative,tree,'招待者');
  insert into public.user_person_links(user_id,person_id,role) values(actor,subject,'self'),(guest,relative,'self');
  insert into public.family_memberships(family_id,user_id,person_id,status,accepted_at)
    values(tree,guest,relative,'active',now());
  insert into family_private.household_invites(token_hash,family_id,person_id,issuer_id,recipient_user_id,include_family,books,accepted_at,accepted_by)
    values(decode(replace(gen_random_uuid()::text,'-',''),'hex'),tree,relative,actor,guest,true,'[]',now(),guest);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',guest,'role','authenticated')::text,true);
  if public.prepare_story_sharing(subject) is not null or
    public.prepare_story_sharing(relative)->>'scope' is distinct from 'private'
    or exists(select from family_private.sharing_groups where family_id=tree) then raise exception 'invite boundary'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  if public.family_person_ring_area(subject)->>'scope' is distinct from 'private' then raise exception 'unexpected baseline'; end if;
  area:=public.prepare_story_sharing(subject);
  grp:=(area->'group_ids'->>0)::uuid;
  if grp is null or area->>'scope' is distinct from 'group' or area#>>'{groups,0,solo_admin}' is distinct from 'true'
    or area->>'configured' is distinct from 'false' then raise exception 'owner setup %',area; end if;
  if public.prepare_story_sharing(subject) is distinct from area then raise exception 'repeat'; end if;
  insert into family_private.first_story_sharing(person_id,scope,group_ids) values(subject,'private','{}');
  insert into family_private.sharing_group_members(group_id,user_id,is_admin) values(grp,guest,false);
  area:=public.prepare_story_sharing(subject);
  if area->>'scope' is distinct from 'private' or area#>>'{groups,0,solo_admin}' is distinct from 'false'
    then raise exception 'privacy'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',guest,'role','authenticated')::text,true);
  if public.prepare_story_sharing(relative)->'group_ids' is distinct from jsonb_build_array(grp) then raise exception 'membership'; end if;
  delete from family_private.sharing_group_members where group_id=grp and user_id=guest;
  if public.prepare_story_sharing(relative)->>'scope' is distinct from 'private' then raise exception 'former member'; end if;
end;
$test$;
rollback;
