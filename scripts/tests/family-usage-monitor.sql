-- Run in TEST after the migration. No fixture is committed.
begin;
insert into auth.users(id) values
  ('790b8f55-e708-4a6a-86e1-535828229001'),
  ('790b8f55-e708-4a6a-86e1-535828229002'),
  ('790b8f55-e708-4a6a-86e1-535828229003');
insert into public.admin_users(user_id,role) values ('790b8f55-e708-4a6a-86e1-535828229003','owner');
insert into public.families(id,owner_user_id,name) values
  ('790b8f55-e708-4a6a-86e1-535828229010','790b8f55-e708-4a6a-86e1-535828229001','利用計測テスト');
insert into public.persons(id,family_id,display_name) values
  ('790b8f55-e708-4a6a-86e1-535828229020','790b8f55-e708-4a6a-86e1-535828229010','利用計測テスト');
insert into public.user_person_links(user_id,person_id,role) values
  ('790b8f55-e708-4a6a-86e1-535828229001','790b8f55-e708-4a6a-86e1-535828229020','self');
insert into public.family_free_stories(id,family_id,person_id,question_slot,question_key,question_text,body,visibility,created_by) values
  ('790b8f55-e708-4a6a-86e1-535828229030','790b8f55-e708-4a6a-86e1-535828229010','790b8f55-e708-4a6a-86e1-535828229020',1,'fixture-1','fixture','private fixture body','private','790b8f55-e708-4a6a-86e1-535828229001'),
  ('790b8f55-e708-4a6a-86e1-535828229031','790b8f55-e708-4a6a-86e1-535828229010','790b8f55-e708-4a6a-86e1-535828229020',2,'fixture-2','fixture','','private','790b8f55-e708-4a6a-86e1-535828229001');

insert into storage.objects(bucket_id,name,metadata) values
  ('family-free-media','790b8f55-e708-4a6a-86e1-535828229001/790b8f55-e708-4a6a-86e1-535828229030/synthetic.m4a','{"size":12,"mimetype":"audio/mp4"}');
insert into public.family_free_story_media(id,story_id,asset_type,storage_bucket,storage_path,uploaded_by) values
  ('790b8f55-e708-4a6a-86e1-535828229040','790b8f55-e708-4a6a-86e1-535828229030','audio','family-free-media','790b8f55-e708-4a6a-86e1-535828229001/790b8f55-e708-4a6a-86e1-535828229030/synthetic.m4a','790b8f55-e708-4a6a-86e1-535828229001');

set local role authenticated;
select set_config('request.jwt.claim.sub','790b8f55-e708-4a6a-86e1-535828229001',true);
select public.record_family_usage('790b8f55-e708-4a6a-86e1-535828229010','story_saved','free','790b8f55-e708-4a6a-86e1-535828229030');
select public.record_family_usage('790b8f55-e708-4a6a-86e1-535828229010','story_saved','free','790b8f55-e708-4a6a-86e1-535828229030');
select public.record_family_usage('790b8f55-e708-4a6a-86e1-535828229010','story_saved','free','790b8f55-e708-4a6a-86e1-535828229031');
select public.record_family_usage('790b8f55-e708-4a6a-86e1-535828229010','story_opened','free','790b8f55-e708-4a6a-86e1-535828229030');
select public.record_family_usage('790b8f55-e708-4a6a-86e1-535828229010','voice_played','free','790b8f55-e708-4a6a-86e1-535828229030');
select set_config('request.jwt.claim.sub','790b8f55-e708-4a6a-86e1-535828229002',true);
select public.record_family_usage('790b8f55-e708-4a6a-86e1-535828229010','story_opened','free','790b8f55-e708-4a6a-86e1-535828229030');
do $test$
begin
  begin
    perform public.family_usage_report();
    raise exception 'non-owner report granted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_family_usage_exclusion('family','790b8f55-e708-4a6a-86e1-535828229010',true);
    raise exception 'non-owner configuration granted';
  exception when insufficient_privilege then null;
  end;
end $test$;

select set_config('request.jwt.claim.sub','790b8f55-e708-4a6a-86e1-535828229003',true);
do $test$
declare
  tree uuid := '790b8f55-e708-4a6a-86e1-535828229010';
  result jsonb;
begin
  result := public.family_usage_report(input_family=>tree);
  if (result#>>'{metrics,active}')::int is distinct from 1 then raise exception 'active household count incorrect'; end if;
  if (result#>>'{rows,0,stories}')::int is distinct from 1 then raise exception 'story saving or retry count incorrect'; end if;
  if (result#>>'{rows,0,active_people}')::int is distinct from 1 then raise exception 'outsider counted'; end if;
  if not exists(select from jsonb_array_elements(result->'history') e
    where e->>'kind'='voice_played' and (e->>'count')::int=1) then raise exception 'voice event unavailable'; end if;
  if exists(select from jsonb_array_elements(result->'history') e where e->>'kind'='story_saved' and (e->>'count')::int<>1)
    then raise exception 'duplicate save'; end if;
  if result::text like '%private fixture body%' or result::text like '%790b8f55-e708-4a6a-86e1-535828229030%' then raise exception 'private payload'; end if;
  if jsonb_array_length(result->'retention')<>0 then raise exception 'immature cohort counted'; end if;
  perform public.set_family_usage_exclusion('family',tree,true);
  if jsonb_array_length(public.family_usage_report(input_family=>tree)->'rows')<>0 then raise exception 'excluded household counted'; end if;
  result := public.family_usage_report(input_family=>tree,input_include_excluded=>true,input_grain=>'day');
  if (result#>>'{rows,0,excluded}')::boolean is distinct from true then raise exception 'excluded household unavailable'; end if;
end $test$;
reset role;
select 'family usage TEST passed' as result;
rollback;
