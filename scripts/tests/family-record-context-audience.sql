-- Run on isolated TEST. All fixtures roll back.
begin;

insert into auth.users(id,email)
select ('ba253610-0000-4000-8000-00000000000' || n)::uuid,
  'family-record-context-' || n || '@example.invalid' from generate_series(1,4) n;
insert into public.families(id,owner_user_id)
values ('ba253610-0000-4000-8000-000000000010','ba253610-0000-4000-8000-000000000001');
insert into public.persons(id,family_id,display_name)
select ('ba253610-0000-4000-8000-00000000001' || n)::uuid,
  'ba253610-0000-4000-8000-000000000010','TEST context ' || n
from generate_series(1,5) n;
insert into public.user_person_links(user_id,person_id,role)
select ('ba253610-0000-4000-8000-00000000000' || n)::uuid,
  ('ba253610-0000-4000-8000-00000000001' || n)::uuid,'self'
from generate_series(1,3) n;
insert into public.family_memberships(family_id,user_id,person_id,accepted_at)
select 'ba253610-0000-4000-8000-000000000010',
  ('ba253610-0000-4000-8000-00000000000' || n)::uuid,
  ('ba253610-0000-4000-8000-00000000001' || n)::uuid,now()
from generate_series(2,3) n;
insert into family_private.household_invites(token_hash,family_id,person_id,issuer_id,recipient_user_id,
  include_family,books,accepted_at,accepted_by)
select decode('ba2536100000000' || n,'hex'),'ba253610-0000-4000-8000-000000000010',
  ('ba253610-0000-4000-8000-00000000001' || n)::uuid,'ba253610-0000-4000-8000-000000000001',
  ('ba253610-0000-4000-8000-00000000000' || n)::uuid,true,'[]',now(),
  ('ba253610-0000-4000-8000-00000000000' || n)::uuid
from generate_series(2,3) n;
insert into family_private.sharing_groups(id,family_id,name,created_by)
values ('ba253610-0000-4000-8000-000000000020','ba253610-0000-4000-8000-000000000010',
 'TEST 父のグループ','ba253610-0000-4000-8000-000000000001');
insert into family_private.sharing_group_members(group_id,user_id,is_admin) values
 ('ba253610-0000-4000-8000-000000000020','ba253610-0000-4000-8000-000000000001',true),
 ('ba253610-0000-4000-8000-000000000020','ba253610-0000-4000-8000-000000000002',false);

set local role authenticated;
set local request.jwt.claims='{"sub":"ba253610-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}';
insert into public.family_record_assets (id,family_id,asset_type) values
 ('ba253610-0000-4000-8000-000000000031','ba253610-0000-4000-8000-000000000010','photo'),
 ('ba253610-0000-4000-8000-000000000032','ba253610-0000-4000-8000-000000000010','video');
insert into storage.objects (bucket_id,name,metadata) values
 ('family-record-media','ba253610-0000-4000-8000-000000000001/ba253610-0000-4000-8000-000000000031/original','{"size":120}'),
 ('family-record-media','ba253610-0000-4000-8000-000000000001/ba253610-0000-4000-8000-000000000032/original','{"size":120}');
select public.save_family_record_shelf(
 '[{"id":"ba253610-0000-4000-8000-000000000031"},{"id":"ba253610-0000-4000-8000-000000000032"}]',
 array['ba253610-0000-4000-8000-000000000011','ba253610-0000-4000-8000-000000000014',
  'ba253610-0000-4000-8000-000000000015']::uuid[]);
select public.set_family_record_asset_scope('ba253610-0000-4000-8000-000000000031','tree');
select public.set_family_person_record_scope('ba253610-0000-4000-8000-000000000014','group',
 array['ba253610-0000-4000-8000-000000000020']::uuid[]);
select public.set_family_person_record_scope('ba253610-0000-4000-8000-000000000011','private');

set local request.jwt.claims='{"sub":"ba253610-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}';
do $$
declare summary jsonb;
  open_path text;
  group_path text;
begin
 select to_jsonb(record) into strict summary from public.list_family_person_record_context('ba253610-0000-4000-8000-000000000015') record;
 if summary->>'id'<>'ba253610-0000-4000-8000-000000000031'
   or summary ?| array['person_ids','person_id','people','association_count','owner_user_id']
   or (summary->>'can_edit')::boolean then
   raise exception 'public-page list exposed another placement or editing';
 end if;
 select path into strict open_path from public.resolve_family_record_context(
   'ba253610-0000-4000-8000-000000000015','ba253610-0000-4000-8000-000000000031');
 select path into strict group_path from public.resolve_family_record_context(
   'ba253610-0000-4000-8000-000000000014','ba253610-0000-4000-8000-000000000031');
 if open_path<>group_path or exists (
   select from public.resolve_family_record_context('ba253610-0000-4000-8000-000000000011',
     'ba253610-0000-4000-8000-000000000031')
 ) or exists(select from public.family_record_people)
   or exists(select from storage.objects where bucket_id='family-record-media') then
   raise exception 'association, private page, or direct Storage escaped the contextual check';
 end if;
 begin
   perform public.set_family_record_asset_scope('ba253610-0000-4000-8000-000000000031','private');
   raise exception 'viewer changed someone else''s asset';
 exception when insufficient_privilege then null;
 end;
end $$;

set local request.jwt.claims='{"sub":"ba253610-0000-4000-8000-000000000003","role":"authenticated","is_anonymous":false}';
do $$
begin
 if (select count(*) from public.list_family_person_record_context('ba253610-0000-4000-8000-000000000015'))<>1
   or exists(select from public.list_family_person_record_context('ba253610-0000-4000-8000-000000000014'))
   or exists(select from public.resolve_family_record_context('ba253610-0000-4000-8000-000000000014',
     'ba253610-0000-4000-8000-000000000031')) then
   raise exception 'audience of one person page changed another or allowed group bypass';
 end if;
end $$;

set local request.jwt.claims='{"sub":"ba253610-0000-4000-8000-000000000004","role":"authenticated","is_anonymous":false}';
do $$
begin
 if exists(select from public.list_family_person_record_context('ba253610-0000-4000-8000-000000000015'))
   or exists(select from public.resolve_family_record_context('ba253610-0000-4000-8000-000000000015',
     'ba253610-0000-4000-8000-000000000031')) then raise exception 'nonmember access'; end if;
end $$;

set local request.jwt.claims='{"sub":"ba253610-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}';
select public.set_family_person_record_scope('ba253610-0000-4000-8000-000000000014','private');
select public.set_family_record_asset_scope('ba253610-0000-4000-8000-000000000032','tree');
set local request.jwt.claims='{"sub":"ba253610-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}';
do $$
begin
 if exists(select from public.list_family_person_record_context('ba253610-0000-4000-8000-000000000014'))
   or (select count(*) from public.list_family_person_record_context('ba253610-0000-4000-8000-000000000015')) <> 2 then
   raise exception 'changing one page narrowed other pages, or explicitly shared video missing';
 end if;
end $$;

set local request.jwt.claims='{"sub":"ba253610-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}';
select public.set_family_record_asset_scope('ba253610-0000-4000-8000-000000000031','private');
set local request.jwt.claims='{"sub":"ba253610-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}';
do $$
begin
 if exists(select from public.resolve_family_record_context('ba253610-0000-4000-8000-000000000015',
   'ba253610-0000-4000-8000-000000000031')) then raise exception 'global privacy did not revoke the open page'; end if;
end $$;

rollback;
select 'passed photo and video contexts, independently narrowed pages, unchanged old privacy, safe associations and direct Storage' as result;
