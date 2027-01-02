// Offline PostgreSQL fixture. No customer records or project credentials required.
const {PGlite}=require(process.env.QA_PGLITE_PATH || '@electric-sql/pglite')
const fs=require('node:fs'),assert=require('node:assert/strict')
const read=n=>fs.readFileSync('supabase/migrations/'+n+'.sql','utf8')
const fam='00000000-0000-0000-0000-000000000001'
async function setup(){
 const db=new PGlite()
 await db.exec(`
 create schema auth; create schema family_private; create role authenticated; create role anon;
 create function auth.uid() returns uuid language sql stable as $$select current_setting('test.actor')::uuid$$;
 set test.actor='${fam}';
 create table families(id uuid primary key,owner_user_id uuid);
 insert into families values('${fam}','${fam}');
 create table persons(id uuid primary key,family_id uuid,created_at timestamptz,display_name text,family_name text,given_name text,birth_year int,death_year int,is_deceased bool,portrait_storage_path text,gender text,birth_month int,birth_day int,birth_time time,death_month int,death_day int,notes text,birth_historical_date jsonb,death_historical_date jsonb,family_name_kana text,given_name_kana text,maiden_name text,maiden_name_kana text,portrait_source_storage_path text);
 create table family_record_people(person_id uuid,record_id uuid);
 create table family_record_assets(id uuid,family_id uuid,title text,created_at timestamptz,owner_user_id uuid,ready bool,removed_at timestamptz,timeline_person_id uuid);
 create function family_private.read_family_record_context(uuid) returns setof public.family_record_assets language sql as $$select a.* from public.family_record_assets a join public.family_record_people l on l.record_id=a.id where l.person_id=$1 and a.title<>'private'$$;
 create table family_memberships(family_id uuid,person_id uuid,status text,accepted_at timestamptz,revoked_at timestamptz);
 create table user_person_links(person_id uuid,user_id uuid,role text);
 create table book_projects(id uuid,family_id uuid,subject_person_id uuid,project_type text,status text,access_status text);
 create table voice_publications(book_project_id uuid,status text);
 create table book_work_manifests(book_project_id uuid,confirmed_at timestamptz);
 create table family_private.tree_contributors(person_id uuid,registered_at timestamptz,registered_by uuid);
 create table family_private.basic_profile_sharing(person_id uuid primary key);
 create table family_private.record_audiences(id uuid,profile_id uuid,scope text);
 create table family_private.person_dispositions(person_id uuid);
 create function family_private.tree_member(uuid,uuid) returns bool language sql stable as $$select $1='${fam}' and $2 in ('${fam}','00000000-0000-0000-0000-000000000002')$$;
 create function family_private.audience_allows(family_private.record_audiences) returns bool language sql as $$select $1.scope='tree'$$;
 create function family_private.household_invited_participant_count(uuid) returns bigint language sql as $$select 0::bigint$$;
 create function family_private.record_shelf_member(uuid) returns bool language sql as $$select true$$;
 create function family_place_access_allowed() returns bool language sql as $$select true$$;
 create function family_person_managed(uuid) returns bool language sql as $$select false$$;
 create function family_person_creator(uuid) returns bool language sql as $$select false$$;
 create function family_private.profile_manager(uuid,uuid) returns bool language sql stable as $$select exists(select from public.user_person_links where person_id=$1 and user_id=auth.uid() and role='self') or ($2=auth.uid() and not exists(select from public.user_person_links where person_id=$1 and role='self'))$$;
 create function list_family_household_picker() returns table(id uuid,name text,can_manage bool,self_name text,is_hidden bool) language sql as $$select id,'test',true,'self',false from public.families where family_private.tree_member(id,auth.uid())$$;
 `)
 await db.exec(read('20261205053333_show_family_person_participation').replace('begin;', 'set check_function_bodies=off;').replace('commit;', 'set check_function_bodies=on;'))
 await db.exec(read('20270102130000_family_home_fast_reads'))
 return db
}
async function measure(db,n){
 await db.exec(`truncate persons,family_private.basic_profile_sharing;
 insert into persons(id,family_id,display_name,created_at,notes,gender,birth_year)
 select md5(i::text)::uuid,'${fam}','家族 '||i,now()+i*interval '1 second','非表示テスト','female',1970 from generate_series(1,${n}) i;
 insert into family_private.basic_profile_sharing select id from persons; analyze persons;`)
 const result={}
 for(const [key,q] of Object.entries({count:'select registered_person_count::int n from list_family_household_picker_registered_people()',home:`select * from family_home_roster('${fam}')`,tree:`select * from read_family_tree_people('${fam}')`})){
  const t=performance.now(),{rows}=await db.query(q)
  console.log(n,key,Math.round(performance.now()-t),'ms')
  if(key==='count')assert.equal(rows[0].n,n)
  else {assert.equal(rows.length,n);result[key]=rows.map(x=>Object.values(x)[0])}
 }
 assert(!('notes' in result.home[0]))
 assert.equal(result.tree[0].notes,'非表示テスト')
 return result
}
async function test(){
 const db=await setup()
 for(const n of [146,500,800])await measure(db,n)
 await db.exec(`insert into family_record_assets select md5(x)::uuid,'${fam}',x,now(),'${fam}',true,null,md5('2')::uuid from unnest(array['public','private']) x;
 insert into family_record_people select md5(n)::uuid,a.id from family_record_assets a cross join unnest(array['1','2']) n;`)
 const memories=await db.query(`select title,person_id=md5('2')::uuid as preferred from family_private.home_memory_rows('${fam}')`)
 assert.deepEqual(memories.rows,[{title:'public',preferred:true}])
 await db.exec(`insert into family_private.person_dispositions values(md5('3')::uuid);
 insert into family_private.record_audiences values(gen_random_uuid(),md5('1')::uuid,'private');
 insert into user_person_links values(md5('1')::uuid,'00000000-0000-0000-0000-000000000002','self');`)
 for(const rpc of ['family_home_roster','read_family_tree_people']){
  const {rows}=await db.query(`select p from ${rpc}('${fam}') p`)
  assert.equal(rows.length,799)
  assert.equal(rows[0].p.display_name,'非公開の人物')
  for(const k of ['notes','birth_year','gender','portrait_storage_path'])assert(!(k in rows[0].p))
 }
 assert.equal((await db.query('select registered_person_count::int n from list_family_household_picker_registered_people()')).rows[0].n,799)
 assert.equal((await db.query(`select name from family_private.home_active_people('${fam}') where person_id=md5('1')::uuid`)).rows[0].name,'非公開の人物')
 await db.exec("set test.actor='00000000-0000-0000-0000-000000000002'")
 assert.equal((await db.query(`select p from family_home_roster('${fam}') p limit 1`)).rows[0].p.display_name,'家族 1')
 await db.exec("set test.actor='00000000-0000-0000-0000-000000000003'")
 for(const rpc of ['family_home_roster','read_family_tree_people','family_private.home_active_people'])
  assert.equal((await db.query(`select * from ${rpc}('${fam}')`)).rows.length,0)
 assert.equal((await db.query('select * from list_family_household_picker_registered_people()')).rows.length,0)
 await db.close()
 console.log('visibility and counts OK')
}
if(require.main===module)test().catch(e=>{console.error(e.message,e.position);process.exit(1)})
module.exports={setup,measure}
