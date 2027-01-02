// Run from repo root with @electric-sql/pglite, playwright-core, Chrome and a Vite build.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {build} from 'esbuild';
const {PGlite}=await import(process.env.PROOF_PG||'@electric-sql/pglite');
const {chromium}=await import(process.env.PROOF_PW||'playwright-core');
const db=new PGlite();
const [pid,user,owner,operator,other]=[1,2,3,4,5].map(n=>'00000000-0000-4000-8000-00000000000'+n);
await db.exec(`
create role anon; create role authenticated; create schema auth; create schema book_studio;
create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid',true)::uuid $$;
create table book_studio.drafts(project uuid primary key, account uuid, subject uuid,stage text);
create table public.book_projects(id uuid primary key,owner_user_id uuid, subject_person_id uuid,family_id uuid,status text,production_method_v2 text,access_status text);
create table public.persons(id uuid,family_id uuid);
create table public.user_person_links(user_id uuid,person_id uuid,role text);
create table public.admin_users(user_id uuid,role text,is_active boolean);
create table public.book_work_manifests(book_project_id uuid,confirmed_at timestamptz);
create function public.experience_data_allowed(uuid,boolean) returns boolean language sql as $$select true$$;
insert into book_studio.drafts values ('${pid}','${user}','${user}','released');
insert into public.book_projects values ('${pid}','${user}','${user}','${pid}','active','interview_staff','paid');
insert into public.persons values ('${user}','${pid}');
insert into public.user_person_links values ('${user}','${user}','self');
insert into public.admin_users values ('${owner}','owner',true),('${operator}','operator',true);`);
await db.exec(readFileSync('supabase/migrations/20270102094000_first_proof_comments.sql','utf8'));
async function rpc(actor,{cmd='read',rev=null,payload={}}={}){
  try{return await db.transaction(async tx=>{
    await tx.exec('set local role authenticated');
    await tx.query("select set_config('test.uid',$1,true)",[actor]);
    return (await tx.query("select public.book_proof_review($1,$2,$3,$4) as data",[pid,cmd,rev,JSON.stringify(payload)])).rows[0];
  })}catch(e){return {error:{message:e.message,code:e.code}}}
}
assert.deepEqual(await rpc(user),{data:{enabled:false}});
for(const actor of [user,operator,other])assert.equal((await rpc(actor,{cmd:'open'})).error.code,'42501');
assert.equal((await rpc(other)).error.code,'42501');
const assets=(process.env.PROOF_DIST||'dist')+'/assets/';
const css=readdirSync(assets).filter(x=>/^(app|index)-.*css$/.test(x)).map(x=>readFileSync(assets+x,'utf8')).join('\n');
const built=await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
import React from 'react';
import {createRoot} from 'react-dom/client';
import Viewer from './src/BookPaperViewer.jsx';
import {ProofDeskEntry} from './src/BookProofReview.jsx';
const root=createRoot(document.querySelector('#root'));
const pages=[1,2,3].map(pageNumber=>({kind:'story-body',storyId:'a',pageNumber}));
window.show=(admin,pid)=>{
 const client={rpc:(name,args)=>window.qaRPC(admin,args)};
 const printHtml=pages.map(p=>'<section class="book-page" style="padding:90px;font:24px/2 serif">春の記憶　'+p.pageNumber+'<p>桜が咲くと、家族で川沿いを歩きました。</p></section>').join('');
 root.render(admin?<ProofDeskEntry client={client} pid={pid}/>:<Viewer inline open printHtml={printHtml} pages={pages} initialPageNumber={2} proof={{client,pid,stories:[{id:'a',question:'春の記憶'}]}}/>)
}`},bundle:true,write:false,outdir:'test'});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try{
 for(const width of [1280,390]){
  await db.exec('truncate book_studio.proof_reviews');
  const p=await browser.newPage({viewport:{width,height:844},hasTouch:width<500});
  p.setDefaultTimeout(3500);
  p.on('pageerror',e=>console.error(e.message));
  await p.route('**/*',r=>r.request().url()==='http://proof.test/'?r.fulfill({contentType:'text/html',body:'<div id="root"></div>'}):r.abort());
  await p.exposeFunction('qaRPC',(admin,args)=>rpc(admin?owner:user,args));
  await p.goto('http://proof.test/');
  await p.addStyleTag({content:css+'\n.book-paper-embedded{height:95vh}'});
  for(const file of built.outputFiles)if(file.path.endsWith('.js'))await p.addScriptTag({content:file.text});else await p.addStyleTag({content:file.text});
  const show=admin=>p.evaluate(([a,id])=>window.show(a,id),[admin,pid]);
  const button=name=>p.getByRole('button',{name,exact:typeof name==='string'});
  const click=name=>button(name).click();
  try{
   await show(true);await click('原稿チェック');await click('本人の紙面で原稿チェックを開始');
   await p.getByText('本人への付箋（ページ指定）').click();
   await p.getByLabel('ページ番号').fill('2');await p.getByLabel('付箋の内容').fill('表記に変更があればお知らせください。');
   await click('付箋を保存');await p.getByText(/2ページ.*表記/).waitFor();
   for(const body of ['　 ',null,{}])assert.equal((await rpc(user,{cmd:'send',rev:2,payload:{body,tags:['text']}})).error.message,'invalid_comment');
   assert.equal((await rpc(user,{cmd:'send',rev:1})).error.message,'review_changed');
   await show(false);await p.getByText('ご確認ください').click();
   const target=/2頁.*このページ/;
   assert.equal(await button(/このページにコメント/).count(),width>500?2:1);
   await click(target);
   const field=p.locator('dialog textarea');
   assert(await field.isDisabled());
   await click('文章の手直し');await click('掲載を控えたい');
   assert.match(await field.getAttribute('placeholder'),/△△.*\n.*省いて/);
   await field.fill('　 ');assert(await button('コメントを送る').isDisabled());
   await field.fill('「川沿い」を「川辺」に。地名は省いてください。');
   assert(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
   if(process.env.PROOF_SHOTS)await p.screenshot({path:process.env.PROOF_SHOTS+'/proof-'+width+'.png'});
   await click('コメントを送る');await click(/2頁.*送信済み/);await field.fill('川辺に変更');await click('変更を送る');
   await click(/2頁.*送信済み/);await click('送信を取り消す');await click('取り消す');
   await click('全画面');await click(target);await click('その他');await field.fill('川辺に変更');await click('コメントを送る');
   await button(/2頁.*送信済み/).waitFor();
   if(width<500)await click('次のページ');
   await click('原稿の確認を終える');await click('確認を終える');await p.getByText('原稿の確認を終えました').waitFor();
   const {data}=await rpc(operator);
   assert.equal(data.comments.length,1);assert.match(data.comments[0].snapshot.text,/桜/);
   assert.equal((await rpc(user,{cmd:'cancel',rev:data.revision})).error.message,'review_closed');
   await show(true);await click('原稿チェック');await click('対応済みにする');await button('未対応に戻す').waitFor();
   console.log(width,'passed');
  }
  finally{await p.close()}
 }
 await db.exec('truncate book_studio.proof_reviews');
 await rpc(owner,{cmd:'open'});
 assert((await rpc(user,{cmd:'finish',rev:1})).data.finished);
 await db.exec("insert into book_work_manifests values ('"+pid+"',now())");
 assert.deepEqual(await rpc(owner,{cmd:'resolve'}),{data:{locked:true}});
 console.log('No-comment finish and locked book passed');
}finally{await browser.close();await db.close()}
