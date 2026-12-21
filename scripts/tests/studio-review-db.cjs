const {PGlite}=require(process.env.QA_PGLITE_PATH||'@electric-sql/pglite')
const assert=require('node:assert/strict')
const id=i=>'10000000-0000-0000-0000-'+String(i).padStart(12,'0')
;(async()=>{
const db=new PGlite()
await db.exec(`create role anon; create role authenticated; create schema book_studio; create schema auth;
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create function public.experience_data_allowed(uuid,boolean) returns boolean language sql as $$ select true $$;
create table admin_users(user_id uuid,is_active bool,role text);
create table book_studio.events(project uuid,actor uuid,action text,revision int);
create table book_studio.drafts(project uuid,account uuid,subject uuid,stage text,locked jsonb,revision int);
create table persons(id uuid,family_id uuid);
create table book_projects(id uuid,owner_user_id uuid,subject_person_id uuid,family_id uuid,production_method_v2 text,status text,access_status text);
create table user_person_links(user_id uuid,person_id uuid,role text);
create table family_free_stories(id uuid,question_text text,body text,person_id uuid,family_id uuid,created_by uuid,visibility text);
create table family_free_story_media(story_id uuid,storage_bucket text,storage_path text,asset_type text,created_at timestamp,uploaded_by uuid);
create table answers(id uuid,book_project_id uuid,subject_person_id uuid,user_id uuid,user_question_id uuid,question_id uuid,transcript_edited text,transcript_readable text,transcript_clean text,answer_personal_only boolean,access_override text);
create table media_assets(answer_id uuid,book_project_id uuid,user_id uuid,asset_type text,storage_path text,created_at timestamp);
create table user_questions(id uuid,book_project_id uuid,question_text_snapshot text,custom_question_text text);
create table questions(id uuid,content text);
create table family_ring_story_editions(answer_id uuid,person_id uuid,book_project_id uuid,visibility text,body text);
insert into admin_users values('${id(1)}',true,'operator'),('${id(8)}',false,'owner');
insert into book_projects values('${id(2)}','${id(3)}','${id(4)}','${id(5)}','interview_staff','active','paid');
insert into persons values('${id(4)}','${id(5)}');
insert into user_person_links values('${id(3)}','${id(4)}','self');
insert into book_studio.drafts values('${id(2)}','${id(3)}','${id(4)}','editing','{"id":"${id(6)}","path":"${id(3)}/${id(6)}/studio-x.mp4","title":"draft","body":"original"}',1);
insert into family_free_stories values('${id(7)}','private','free','${id(4)}','${id(5)}','${id(3)}','private'),('${id(8)}','excluded','other','${id(9)}','${id(5)}','${id(3)}','private');
insert into answers values('${id(10)}','${id(2)}','${id(4)}','${id(3)}',null,null,'book','','',true,null);
insert into family_ring_story_editions values('${id(10)}','${id(4)}','${id(2)}','private','edition');
`)
await db.exec(require('fs').readFileSync('supabase/migrations/20261222091000_studio_story_review.sql','utf8'))
const query=async(actor,pid=2,recipient=3)=>{
await db.exec("set role authenticated; set test.uid='"+id(actor)+"'")
return (await db.query("select studio_story_review($1,$2) as result",[id(pid),id(recipient)])).rows[0].result}
for(const args of [[3],[8],[9],[1,2,9],[1,9,3]])await assert.rejects(query(...args),{code:'42501'})
let a=await query(1)
assert.equal(a.length,3);assert.equal(a.find(x=>x.source==='BOOK').edition,'edition')
assert.ok(a.some(x=>x.media?.[0].path.endsWith('studio-x.mp4')))
await db.exec("reset role; update book_studio.drafts set stage='released';update family_free_stories set body='latest'")
a=await query(1);assert.equal(a.length,2);assert.ok(a.some(x=>x.body==='latest'))
await db.exec("reset role; update admin_users set is_active=false")
await assert.rejects(query(1),{code:'42501'})
console.log('PASS draft, free, BOOK, edition, released, revoked, wrong project, wrong user, inactive, customer')
await db.close()
})().catch(e=>{console.error(e.message,e.where);process.exit(1)})
