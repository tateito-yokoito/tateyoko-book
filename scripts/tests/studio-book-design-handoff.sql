-- Run against the TEST database after applying the studio design migration.
begin;
do $test$
declare
  staff uuid:=gen_random_uuid();
  customer uuid:=gen_random_uuid();
  outsider uuid:=gen_random_uuid();
  account_family uuid:=gen_random_uuid();
  subject uuid:=gen_random_uuid();
  project uuid:=gen_random_uuid();
  paid_order uuid:=gen_random_uuid();
  cover public.book_cover_settings;
  draft_result jsonb;
  released_answer uuid;
  released_photo uuid;
  cover_path text:='interview-work/'||project||'/'||gen_random_uuid()||'.jpg';
  premium_path text:='interview-work/'||project||'/'||gen_random_uuid()||'.jpg';
  story_photo text:='interview-work/'||project||'/'||gen_random_uuid()||'.jpg';
  story_audio text:='interview-work/'||project||'/'||gen_random_uuid()||'.m4a';
  draft_doc jsonb;
begin
  insert into auth.users(id,is_anonymous) values(staff,false),(customer,false),(outsider,false);
  insert into public.profiles(id) values(customer) on conflict(id) do nothing;
  insert into public.admin_users(user_id,is_active,role) values(staff,true,'owner');
  insert into public.families(id,owner_user_id) values(account_family,customer);
  insert into public.persons(id,family_id,display_name) values(subject,account_family,'TEST 引き渡し');
  insert into public.user_person_links(user_id,person_id,role) values(customer,subject,'self');
  insert into public.book_projects(id,family_id,owner_user_id,subject_person_id,status,access_status,production_method_v2,purchased_edition_v2)
  values(project,account_family,customer,subject,'active','paid','interview_staff','premium');
  insert into public.commerce_orders(id,order_number,purchaser_user_id,book_project_id,order_type,product_code,status,amount_subtotal,amount_total,
    edition_v2,production_method_v2,pricing_version)
  values(paid_order,'QA-'||paid_order,customer,project,'self','premium_bundle_v2','paid',100,100,'premium','interview_staff','v2');
  insert into public.experience_contracts(order_id,purchaser_user_id,book_project_id,subject_person_id,purchase_kind,base_paid_amount,
    policy_version,guarantee_days,payment_confirmed_at,production_started_at,main_experience_started_at,production_expires_at)
  values(paid_order,customer,project,subject,'self',100,'2.1',null,now(),now(),now(),now()+interval '1 day');
  insert into storage.objects(bucket_id,name,metadata) values
    ('photos',cover_path,'{"size":100}'),('photos',premium_path,'{"size":100}'),
    ('photos',story_photo,'{"size":100}'),('audio',story_audio,'{"size":100}');
  draft_doc:=jsonb_build_object('displayName','TEST 引き渡し','title','表紙TEST','subtitle','副題TEST','footerText','補足TEST',
    'coverPath',cover_path,'transform','{"zoom":1.2}'::jsonb,'ids','["story"]'::jsonb,
    'stories',jsonb_build_array(jsonb_build_object('id','story','question','思い出の話','body','語りの本文。',
      'themeCode','family','themeLabel','家族','themeOrder',1,
      'audio',jsonb_build_array(jsonb_build_object('path',story_audio,'seconds',10)),
      'photos',jsonb_build_array(jsonb_build_object('path',story_photo,'width',640,'height',480)))),
    'coverSettings',jsonb_build_object('print_color','#556655','premium_cover_style','cloth',
      'premium_cover_photo_mode','custom','premium_cover_photo_path',premium_path,'premium_title','増刷表紙',
      'standard_extra_copy_count',2,'premium_copy_count',3,'premium_hardcover_selected',true,
      'paper_layout',jsonb_build_object('choices',jsonb_build_object('story',
        jsonb_build_object('variant','feature','photoIds',jsonb_build_array(story_photo))))));
  perform set_config('request.jwt.claim.sub',staff::text,true);
  draft_result:=public.studio_desk(customer,'start',project,null,'{}');
  draft_result:=public.studio_desk(customer,'save',project,(draft_result->>'revision')::int,draft_doc);
  draft_result:=public.studio_desk(customer,'ready',project,(draft_result->>'revision')::int,'{}');
  perform public.studio_release(project,(draft_result->>'revision')::int,customer);
  perform set_config('request.jwt.claim.sub',customer::text,true);
  set local role authenticated;
  select * into strict cover from public.book_cover_settings where book_project_id=project;
  select id into strict released_answer from public.answers where book_project_id=project;
  select id into strict released_photo from public.media_assets where answer_id=released_answer and asset_type='photo';
  if cover.title <> '表紙TEST' or cover.subtitle <> '副題TEST' or cover.footer_text <> '補足TEST' or cover.print_color <> '#556655'
    or cover.cover_photo_path is distinct from cover_path or cover.cover_photo_transform->>'zoom' <> '1.2'
    or cover.premium_cover_style <> 'cloth' or cover.premium_cover_photo_path is distinct from premium_path
    or cover.premium_title <> '増刷表紙' or cover.standard_extra_copy_count <> 2 or cover.premium_copy_count <> 3
    or cover.paper_layout->'choices'->released_answer::text is distinct from
      jsonb_build_object('variant','feature','photoIds',jsonb_build_array(released_photo))
    or public.get_book_work(project)->'answer_ids' is distinct from jsonb_build_array(released_answer)
  then raise exception 'The released BOOK did not restore the saved design';end if;
  if (select count(*) from storage.objects where bucket_id='photos' and name in(cover_path,premium_path))<>2
  then raise exception 'Customer cannot read released cover photos';end if;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  if exists(select from storage.objects where bucket_id='photos' and name in(cover_path,premium_path))
  then raise exception 'Unrelated user can see released cover photos';end if;
  reset role;
  if (select count(*) from public.commerce_orders where book_project_id=project)<>1
  then raise exception 'Handoff unexpectedly modified orders';end if;
end $test$;
rollback;
