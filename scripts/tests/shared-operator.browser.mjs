import {createRequire} from 'node:module'
import {build} from 'esbuild'
import {createServer} from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)(process.env.QA_PLAYWRIGHT_PATH||'playwright')
const stage=process.env.QA_PUBLIC_TEST_OUTDIR
const appShell=fs.existsSync(stage+'/app-shell.html')?'/app-shell.html':'/index.html'
assert(fs.readFileSync(stage+appShell,'utf8').includes('content="test"'))
const personReopen=process.env.QA_PERSON_REOPEN_ONLY==='true'
const js=await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
import React from 'react'
import {createRoot} from 'react-dom/client'
import Entry from './src/admin/OperatorEntry.jsx'
const people=[{id:'p',given_name:'一郎',display_name:'一郎',updated_at:'2026-01-01',family_joined:true},{id:'m',given_name:'二郎',display_name:'二郎',updated_at:'2026-01-01'}]
const project={id:'b',family_id:'f',owner_user_id:'u',subject_person_id:'p',project_type:'koebook',status:'active',access_status:'paid'}
const stories=Array.from({length:25},(_,i)=>({id:'s'+i,question:'思い出'+(i+1),themeCode:'family',themeLabel:'家族',themeOrder:1,body:'思い出の内容'+(i+1),audio:[],photos:[]}))
const draft={doc:{stories},id:'b',self:'p',name:'一郎',revision:1,base:people,people:structuredClone(people),locked:{id:'lock',title:'非公開の話',body:'非公開の内容'}}
const questions=stories.map((s,i)=>({id:s.id,chapter:s.themeLabel,theme_code:s.themeCode,sequence_order:i+5,text:s.question,answered:true,available:true}))
const answers=stories.map((s,i)=>({id:s.id,question_id:s.id,user_question_id:s.id,book_project_id:'b',transcript_edited:s.body,text:s.body,media:[]}))
const tables={user_person_links:[{person_id:'p'}],book_projects:[project],user_questions:questions,answers}
const rpc={get_family_profile_portrait:{mode:"self",proposals:[],history:[]},family_profile_editor:{person:people[1],base:'base'},family_list_workspaces:[{project_id:'b',person_id:'p',role:'subject'}],family_journey:{project_id:'b',person_id:'p',role:'subject',questions,answers,access:{paid:true,can_create:true,main_started_at:true,production_started_at:true}},get_book_work:{revision:1,answer_ids:stories.map(s=>s.id)},list_family_household_picker_registered_people:[{id:'f',can_manage:true}],read_family_tree_people:people,family_home_growth:{stats:{people:{total:2},participants:{total:1},stories:{total:25}},news:[],graph:{people:people.map(p=>({id:p.id,at:'2026-01-01'})),links:[]},asOf:new Date().toISOString()}}
window.changed=[]
let releaseFacts;
window.releaseFacts=()=>releaseFacts?.();
window.factsPending=false;
const client={functions:{invoke:async(_, {body:b})=>{
 const {name,op}=b
 if(op==='open')return {data:{id:crypto.randomUUID(),mode:b.mode,assisted:b.assisted,recipient:'u',project:b.project,expires:new Date(Date.now()+900000)}}
 if(op==='draft')return {data:structuredClone(draft)}
 if(name==='book_story_text_edit_context')return {data:structuredClone(answers[0])}
 if(name==='family_edit_story'){window.changed.push(name);answers[0].text=answers[0].transcript_edited=b.args.body;return {data:true}}
 if(op==='savePerson'||op==='profile'){
  window.changed.push(op)
  const p=(op==='profile'?people:draft.people)[1]
  p.display_name=p.given_name=b.payload.name||b.payload.given_name
  return {data:op==='profile'?{applied:['given_name'],pending:[]}:draft}
 }
 if(op==='saveDraft'){window.changed.push(op);draft.doc.stories.find(s=>s.id===b.payload.id).body=b.payload.body;return {data:draft}}
 if(${personReopen}&&op==='select'&&name==='family_person_profile_facts'&&b.filters.some(([k,v])=>k==='person_id'&&v==='p')){window.factsPending=true;await new Promise(resolve=>releaseFacts=resolve);return {data:[]}}
 if(op==='select')return {data:structuredClone(tables[name]||[])}
 return {data:structuredClone(rpc[name]||[])}
}}}
createRoot(document.getElementById('root')).render(<><Entry client={client} account="u" name="一郎"/><Entry client={client} account="u" name="一郎" project="b"/></>)`},define:{'import.meta.env.VITE_PUBLIC_TEST_MODE':'"true"','import.meta.env.VITE_SUPABASE_URL':'"https://zpswxefgfabzvxdbtyvq.supabase.co"'},bundle:true,write:false})
const server=createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname
 if(pathname==='/')res.setHeader('Content-Type','text/html; charset=utf-8')
 if(pathname==='/')return res.end('<meta charset="UTF-8"><div id="root"></div><script src="/qa.js"></script>')
 if(pathname==='/qa.js'){res.setHeader('content-type','application/javascript');return res.end(js.outputFiles[0].contents)}
 const file=path.resolve(stage,'.'+(pathname==='/app'?appShell:pathname))
 if(!file.startsWith(path.resolve(stage)+'/')||!fs.existsSync(file)){res.statusCode=404;return res.end()}
 res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/octet-stream')
 fs.createReadStream(file).pipe(res)
})
await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
const browser=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'],executablePath:process.env.QA_CHROME_PATH})
try{
 if(personReopen){
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
  page.setDefaultTimeout(6500);
  await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort());
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.getByRole('button',{name:'制作代行',exact:true}).click();
  const f=page.frameLocator('iframe[title="本人用アプリ"]');
  await f.getByRole('button',{name:'家系図を開く'}).click();
  const person=f.locator('.ft-node.is-center button').first();
  const openPerson=async()=>{await person.click();await f.getByRole('button',{name:'人物ページを開く',exact:true}).click();};
  await openPerson();
  await page.waitForFunction(()=>window.factsPending);
  await f.getByRole('tab',{name:'年表',exact:true}).click();
  await f.getByText('人物ページを読み込んでいます…',{exact:true}).waitFor();
  await f.getByRole('button',{name:'戻る',exact:true}).first().click();
  await openPerson();
  await page.evaluate(()=>window.releaseFacts());
  for(const name of ['年表','年輪','本棚']){
   await f.getByRole('tab',{name,exact:true}).click();
   const tab=f.getByRole('tab',{name,exact:true});
   await tab.waitFor();
   assert.equal(await tab.getAttribute('aria-selected'),'true');
   assert.equal(await f.getByText('人物ページを読み込んでいます…',{exact:true}).count(),0);
  }
  assert.deepEqual(await page.evaluate(()=>window.changed),[]);
  console.log('PASS studio',width);
  await page.close();
 }
 }else for(const width of [1305,390]){
 const page=await browser.newPage({viewport:{width,height:820},serviceWorkers:'block'})
 page.setDefaultTimeout(20000)
 await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort())
 const errors=[];page.on('pageerror',e=>errors.push(e.message))
 page.on('dialog',d=>d.accept())
 await page.goto('http://127.0.0.1:'+server.address().port)
 console.log((await page.locator('body').innerText()).slice(0,100))
 for(const mode of ['閲覧する','代理編集する','制作代行']){
 await page.getByText(mode,{exact:true}).click()
 const f=page.frameLocator('iframe')
 try{
 await f.getByText('家系図を開く',{exact:false}).first().waitFor()
 console.log(mode,width)
 const mic=()=>page.frames()[1].evaluate(()=>document.featurePolicy.allowsFeature('microphone'))
 assert.equal(await mic(),false)
 if(mode==='代理編集する'){
  await page.getByText('対面収録を開始',{exact:true}).click()
  await page.getByText('対面収録を終了',{exact:true}).waitFor()
  await f.getByText('家系図を開く',{exact:false}).first().waitFor()
  assert.equal(await mic(),true)
 assert.equal(await page.frames()[1].evaluate(async()=>{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true})
   try{
    const recorder=new MediaRecorder(stream)
    const done=new Promise(resolve=>{recorder.ondataavailable=e=>resolve(e.data.size>0)})
    recorder.start()
    await new Promise(resolve=>setTimeout(resolve,600))
    recorder.stop()
    return await done
   }finally{stream.getTracks().forEach(track=>track.stop())}
 }),true)
  await page.getByText('対面収録を終了',{exact:true}).click()
  await page.getByText('対面収録を開始',{exact:true}).waitFor()
  await f.getByText('家系図を開く',{exact:false}).first().waitFor()
  assert.equal(await mic(),false)
  assert.deepEqual(await page.evaluate(()=>window.changed),[])
 }else assert.equal(await page.getByText('対面収録を開始',{exact:true}).count(),0)
 await f.getByText('すべての人物を検索').first().click()
 await f.getByText('二郎',{exact:true}).first().click()
 console.log('PERSON', (await f.locator('body').innerText()).slice(0,180))
 await f.getByText('編集',{exact:true}).first().click()
 await f.getByText('保存する',{exact:true}).first().waitFor()
 console.log('PROFILE',(await f.locator('body').innerText()).slice(0,130))
 if(mode==='閲覧する'){assert.equal(await f.locator('input[value=二郎]').first().isEditable(),false)}else{
 await f.locator('input').filter({visible:true}).first().waitFor()
 const input=f.getByDisplayValue?f.getByDisplayValue('二郎'):f.locator('input[value="二郎"]').first()
 await input.fill('三郎')
 await f.getByText('保存する',{exact:true}).first().click()
 await f.getByText(/保存済み：/).first().waitFor()
 }
 await page.frames()[1].goto('http://127.0.0.1:'+server.address().port+'/app')
 if(mode!=='閲覧する'){
 await f.getByText('すべての人物を検索').first().click()
 await f.getByText('三郎',{exact:true}).first().waitFor()
 await page.frames()[1].goto('http://127.0.0.1:'+server.address().port+'/app')
 }
 const book=async()=>{
 await f.getByText('制作を再開する',{exact:false}).first().click()
 await f.getByText(/収録内容|質問と収録内容/).first().waitFor()
 await f.getByText('収録内容を確認する').first().click()
 await f.getByText('25件',{exact:true}).first().click()
 await f.locator('.bc-story').first().click()
 }
 await book()
 await f.getByText('思い出の内容1',{exact:true}).first().waitFor()
 if(mode==='閲覧する'){assert.deepEqual(await page.evaluate(()=>window.changed),[])}else{
 await f.getByText('回答画面で語りを編集').first().click()
 await f.getByText('編集する',{exact:true}).first().click()
 await f.locator('textarea').first().fill('手直しを確認')
 await f.getByText('保存',{exact:true}).first().click()
 await page.waitForFunction(n=>window.changed.includes(n),mode==='制作代行'?'saveDraft':'family_edit_story')
 }
 if(mode!=='閲覧する'){
 await page.frames()[1].goto('http://127.0.0.1:'+server.address().port+'/app')
 await book()
 await f.getByText('手直しを確認',{exact:true}).first().waitFor()
 }
 }catch(e){console.log((await f.locator('body').innerText()).slice(0,440));throw e}
 await page.getByText('終了',{exact:true}).click()
 }
 assert.deepEqual(errors,[])
 assert.deepEqual(await page.evaluate(()=>window.changed),['profile','family_edit_story','savePerson','saveDraft'])
 console.log('PASS',width)
 await page.close()
 }
}finally{await browser.close();server.close()}
