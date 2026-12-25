import test from 'node:test'
import assert from 'node:assert/strict'
import {createOperatorClient} from '../../src/admin/operatorClient.js'

test('view rejects mutations and side effects without creating data requests', async()=>{
 const calls=[]
 const client=createOperatorClient({mode:'view',recipient:'guest'},async b=>calls.push(b),()=>{})
 for(const action of [
  client.rpc('family_edit_story',{}),client.rpc('save_book_selection',{}),client.rpc('write_family_profile_draft',{}),
  client.rpc('commit_family_profile_draft',{}),client.rpc('confirm_family_home_activity',{}),
  client.from('persons').update({given_name:'x'}).eq('id','p').single(),client.from('family_free_stories').update({body:'x'}),
  client.from('book_cover_settings').upsert({title:'x'}),client.auth.updateUser({}),client.storage.from('photos').upload(),
  client.functions.invoke('create-checkout-session',{body:{}}),client.functions.invoke('family-invite',{body:{}})
 ])assert.ok((await action).error)
 assert.deepEqual(calls,[])
 assert.deepEqual((await client.auth.getSession()).data.session,{user:{id:'guest',user_metadata:{}}})
})
test('studio revision checks, signed-in viewer, book and private ring are separated',async()=>{
 const doc={stories:[{id:'s',body:'before',question:'why',audio:[],photos:[]}]}
 const calls=[]
 const client=createOperatorClient({mode:'studio',recipient:'u',project:'p'},async b=>{
  calls.push(b)
  if(b.op==='draft')return {doc,revision:2,self:'a',locked:{id:'l',body:'hidden',path:'x'}}
  if(b.op==='saveDraft')throw Error('conflict')
  return []
 },()=>{})
 const book=(await client.rpc('family_journey',{p:'p'})).data
 assert.equal(book.answers.length,1)
 assert.equal(book.answers[0].text,'before')
 const data=await client.from('family_free_stories').select('*').eq('person_id','a')
 assert.deepEqual(data.data,[])
 assert.equal((await client.privateInterviewRing('a'))[0].body,'hidden')
 assert.deepEqual(await client.privateInterviewRing('other'),[])
 assert.ok((await client.rpc('family_edit_story',{p:'p',answer_id:'s',expected:{body:'before'},body:'after'})).error)
 assert.equal(calls.at(-1).revision,2)
 assert.equal((await client.rpc('family_journey',{p:'p'})).data.answers[0].text,'before')
})

test('read-only cannot attach to either app, even with a valid draft', async()=>{
 const requests=[]
 for(const project of [null,'book']){
  const api=createOperatorClient({mode:'view',recipient:'guest',project},async b=>requests.push(b),()=>{})
  for(const source of ['free','book','portrait','cover']){
   for(const type of ['audio/mp4','image/jpeg']){
    await assert.rejects(api.attachMedia('story',new Blob(['fixture'],{type}),source),/閲覧専用/)
   }
  }
 }
 assert.equal(requests.length,0)
})

test('only production delegation can request a proof for its own BOOK', async()=>{
 const requested=[]
 const proof=new Blob(['%PDF-'],{type:'application/pdf'})
 const send=async body=>{requested.push(body);return proof}
 const edition={schemaVersion:1,mode:'draft'}
 const studio=createOperatorClient({mode:'studio',recipient:'guest',project:'book'},send,()=>{})
 const view=createOperatorClient({mode:'view',recipient:'guest',project:'book'},send,()=>{})
 const support=createOperatorClient({mode:'support',recipient:'guest'},send,()=>{})
 const download=(client,projectId)=>client.functions.invoke('book-pdf',{body:{projectId,edition}})
 assert.equal(studio.canDownloadDraftBookPdf,true)
 assert.equal((await download(studio,'book')).data,proof)
 for(const client of [view,support]){
  assert.equal(client.canDownloadDraftBookPdf,false)
  assert.ok((await download(client,'book')).error)
 }
 assert.ok((await download(studio,'different-book')).error)
 assert.deepEqual(requested,[{op:'draftBookProof',projectId:'book',edition}])
})

test('draft and live audio attachments preserve text across a fresh operator session',async()=>{
 const audio=new Blob(['sample'],{type:'audio/mp4'})
 for(const mode of ['studio','support']){
  const project=mode==='studio'?'book':null
  const store={revision:2,doc:{stories:[{id:'a',body:'既存の文章',audio:[],photos:[]}]}}
  const send=async b=>{
   if(b.op==='draft')return structuredClone(store)
   if(b.op==='select')return [{id:'a',book_project_id:'book',transcript_edited:store.doc.stories[0].body,media:store.doc.stories[0].audio}]
   assert.equal(b.op,'media')
   assert.equal(b.target,'a')
   assert.equal(b.source,'book')
   assert.equal(b.seconds,2)
   assert.equal(b.file.type,'audio/mp4')
   assert.equal(b.revision,project?store.revision:undefined)
   store.doc.stories[0].audio.push({path:'clip.m4a'})
   store.revision++
   return structuredClone(store)
  }
  const open=m=>createOperatorClient({mode:m,recipient:'guest',project},send,()=>{})
  await open(mode).attachMedia('a',audio,'book',{seconds:2})
  const {data}=await open('view').from('answers').select('*').eq('book_project_id','book')
  assert.equal(data[0].transcript_edited,'既存の文章')
  assert.equal(data[0].media[0].path,'clip.m4a')
 }
})

import {createFamilyVoiceService} from '../../src/lib/familyVoice.js'
test('only in-person support may record, skip or advance a chapter',async()=>{
 for(const mode of ['support','studio','view']){
  const log=[]
  const c=createOperatorClient({mode,recipient:'guest'},async b=>log.push(b),()=>{})
  await assert.rejects(c.transcribe(new Blob(['test'],{type:'audio/webm'}),1))
  for(const op of ['family_skip_question','family_theme_navigate','save_shared_book_answer_with_lock','family_commit_voice','family_revise_voice','save_supported_story_text']){
   assert.ok((await c.rpc(op,{})).error)
  }
  assert.deepEqual(log,[])
 }
})
test('review and cancelling have no progress writes, only explicit save reserves and commits',async()=>{
 const log=[]
 const c=createOperatorClient({mode:'support',assisted:true,recipient:'guest'},async b=>{
  log.push(b.name||b.op)
  if(b.op==='transcribe')return '子供の頃の話です。'
  if(b.op==='voiceUpload')return {id:'u'}
  if(b.name==='family_commit_voice'){
   assert.deepEqual(b.args.uploads,['u'])
   assert.equal(b.args.draft.editedText,'子どもの頃の話です。')
   return 'answer'
  }
 },()=>{})
 const service=createFamilyVoiceService(c,{},'project')
 const parts=[{audioBlob:new Blob(['audio'],{type:'audio/webm;codecs=opus'}),duration:3}]
 const data=await service.process(parts,'質問')
 assert.equal(data.transcript,'子供の頃の話です。')
 await service.process(parts,'質問')
 assert.deepEqual(log,['transcribe'])
 assert.equal(await service.save(parts,'question',{...data,editedText:'子どもの頃の話です。'}),'answer')
 assert.deepEqual(log,['transcribe','voiceUpload','family_commit_voice'])
})
test('studio groups and rings persist without publishing or losing the private story', async()=>{
 const state={revision:1,doc:{stories:[]},setup:{groups:[],rings:[]},locked:{id:'private',body:'非公開'},self:'p'}
 const client=()=>createOperatorClient({mode:'studio',recipient:'u',project:'b'},async b=>{
  if(b.op==='select')return []
  if(b.op==='draft')return structuredClone(state)
  assert.equal(b.revision,state.revision)
  if(b.op==='ring')state.setup.rings.push(b.payload)
  else if(b.name==='create_family_sharing_group')state.setup.groups.push({ids:['p'],name:b.args.input_name})
  else throw Error('unexpected operation')
  return {setup:structuredClone(state.setup),locked:null,revision:++state.revision}
 },()=>{})
 const api=client()
 await api.rpc('create_family_sharing_group',{input_name:'家族'})
 const table=()=>api.from('family_free_stories')
 await table().insert({person_id:'p',question_slot:2,question_text:'思い出'})
 const {data:pending}=await table().select().eq('question_slot',2).single()
 assert.equal(state.setup.rings.length,0)
 const saved=await table().update({revision:pending.revision+1,body:'思い出の本文'}).eq('id',pending.id).single()
 assert.equal(saved.data.body,'思い出の本文')
 const reloaded=client()
 assert.equal((await reloaded.rpc('list_family_sharing_groups')).data[0].name,'家族')
 assert.deepEqual((await reloaded.from('family_free_stories').select().eq('person_id','p')).data.map(x=>x.body),['思い出の本文'])
})

test('legacy assisted recording submits reviewed segments together, only after save',async()=>{
 const sent=[]
 const c=createOperatorClient({mode:'support',assisted:true,recipient:'guest'},async b=>{
  sent.push(b)
  return b.op==='transcribe'?'川で魚を釣りました。':'saved-id'
 },()=>{})
 const parts=[1,2].map(()=>({duration:2,audioBlob:new Blob(['fixture'],{type:'audio/webm;codecs=opus'})}))
 const service=createFamilyVoiceService(c,null,'project',undefined,{locked:true})
 const draft=await service.process(parts,'子どもの頃の遊びは？')
 assert.deepEqual(sent.map(b=>b.op),['transcribe','transcribe'])
 await assert.rejects(createFamilyVoiceService(c,null,'project',undefined,{pending:true}).save(parts,'q',draft))
 assert.equal(sent.length,2)
 assert.equal(await service.save(parts,'q',{...draft,editedText:'川で魚を釣りました。'}),'saved-id')
 assert.equal(sent[2].op,'legacyVoice')
 assert.equal(sent[2].locked,true)
 assert.equal(sent[2].moreFiles.length,1)
 assert.equal(sent[2].file.type,'audio/webm')
 assert.equal(sent[2].body,'川で魚を釣りました。')
 for(const mode of ['view','support','studio']){
  const blocked=createOperatorClient({mode,recipient:'guest'},async b=>sent.push(b),()=>{})
  await assert.rejects(blocked.saveLegacyVoice('project','q',parts,draft,null,false))
 }
 assert.equal(sent.length,3)
})

test('TEST edge accepts the actual recording multipart envelope for both BOOK versions', async()=>{
 const {readFile}=await import('node:fs/promises')
 const {transform}=await import('esbuild')
 const source=await readFile(new URL('../../supabase/functions/operator-test/index.ts',import.meta.url),'utf8')
 const parser=source.slice(source.indexOf('function hasMediaHeader'),source.indexOf('import postgres'))+
  'async function parse(req){'+source.slice(source.indexOf('  let b\n  if(req.headers'),source.indexOf('  const data=await request(user!'))+'return b}'
 const {code}=await transform(parser,{loader:'ts',target:'es2022'})
 const parse=Function('check',code+';return parse')(ok=>assert.ok(ok))
 for(const op of ['legacyVoice','transcribe','voiceUpload']){
  const form=new FormData()
  form.append('options',JSON.stringify({op,seconds:4}))
  form.append('file',new Blob([Uint8Array.of(0x1a,0x45,0xdf,0xa3)],{type:'audio/webm'}),'attachment')
  const parsed=await parse(new Request('https://test.invalid/',{method:'POST',body:form}))
  assert.equal(parsed.op,op)
  assert.equal(parsed.audio,true)
  await assert.rejects(parse(new Request('https://test.invalid/',{method:'POST',body:JSON.stringify({op})})))
 }
})

test('production family access uses the authenticated recipient and the read-only RPC', async()=>{
 const {readFile}=await import('node:fs/promises')
 const source=await readFile(new URL('../../supabase/functions/operator-test/index.ts',import.meta.url),'utf8')
 assert.match(source,/const read=new Set\(\('[^']*\bfamily_place_access_allowed\b/)
 assert.match(source,/from auth.users where id=\$\{b.account\} and deleted_at is null and is_anonymous is false/)
 const calls=[]
 const api=createOperatorClient({mode:'studio',recipient:'subject',project:'draft'},async b=>{
   calls.push(b)
   return b.op==='draft'?{doc:{stories:[]}}:true
 },()=>{})
 assert.equal((await api.rpc('family_place_access_allowed')).data,true)
 assert.equal(calls.at(-1).name,'family_place_access_allowed')
})

test('private BOOK finishing loads draft assets and included contributions without writing',async()=>{
 const {loadBookWork}=await import('../../src/lib/bookWork.js')
 const calls=[]
 const client=createOperatorClient({mode:'studio',recipient:'subject',project:'draft'},async b=>{
  calls.push(b.op)
  if(b.op==='draft')return {doc:{stories:[{id:'a',body:'本文',audio:[{path:'audio1'}]}]},locked:{id:'secret'}}
  if(b.op==='sign')return {signedUrl:'test'}
  if(b.op==='included')return {success:true,contributions:[]}
  throw Error('unexpected')
 },()=>{})
 const result=await loadBookWork(client,'draft',true)
 assert.deepEqual(result.work.answer_ids,['a'])
 assert.equal(result.mediaByAnswerId.a[0].url,'test')
 assert.equal((await client.functions.invoke('story-request',{body:{action:'list_included',bookProjectId:'draft'}})).data.success,true)
 assert.equal((await client.rpc('family_story_sharing_choices',{input_story:'secret'})).data.scope,'private')
 assert.equal((await client.rpc('book_answer_lock_state',{p:'draft',target:'a'})).data,false)
 assert.deepEqual(calls,['draft','sign','included'])
})

test('private tree keeps imported parentage, with relationships loaded before people',async()=>{
 const edges=[
  {id:'1',person_a_id:'father',person_b_id:'me',relation_type:'parent_child',parentage_kind:'biological'},
  {id:'2',person_a_id:'mother',person_b_id:'me',relation_type:'parent_child',parentage_kind:'adoptive'},
  {id:'3',person_a_id:'father',person_b_id:'mother',relation_type:'spouse'}
 ]
 for(const mode of ['view','studio']){
  const client=createOperatorClient({mode,project:'draft',recipient:'owner'},async b=>{
   if(b.op==='draft')return {self:'me',relations:edges,people:[{id:'me'},{id:'father',new:'graph',tree_links:edges},{id:'mother',new:'graph'},{id:'son',new:'yes',role:'child'}]}
   if(b.op==='select')return []
   if(b.name==='read_family_tree_people')return [{id:b.args.input_family==='ours'?'me':'other'}]
   throw Error('unexpected write')
  },()=>{})
  const get=id=>client.from('family_person_relations').select('*').eq('family_id',id).order('created_at')
  assert.deepEqual((await get('other')).data,[])
  const {data}=await get('ours')
  assert.deepEqual(data.slice(0,3),edges.map(e=>({...e,family_id:'ours'})))
  assert.equal(data.length,4)
  assert.equal(data[3].person_b_id,'son')
  assert.deepEqual((await get('other')).data,[])
 }
})

test('studio records use scoped reservations and retry without sending the same file twice', async()=>{
 const requests=[],uploads=[];
 const sender=async request=>{
  requests.push(request);
  if(request.op==='studioRecords')return [];
  if(request.op==='reserveStudioRecord')return {path:'recipient/record/original',uploaded:uploads.length>0};
  return {id:request.asset,kind:'photo',title:'思い出'};
 };
 const file=new File([new Uint8Array([137,80,78,71])],'思い出.png',{type:'image/png'});
 const options={uploadStudioRecord:async(path,blob)=>uploads.push({path,blob})};
 const viewer=createOperatorClient({mode:'view',recipient:'recipient',project:'book'},sender,()=>{},options);
 await viewer.studioRecords.load('subject');
 await assert.rejects(viewer.studioRecords.save('subject','record',file),/閲覧専用/);
 assert.deepEqual(requests.map(request=>request.op),['studioRecords']);
 const studio=createOperatorClient({mode:'studio',recipient:'recipient',project:'book'},sender,()=>{},options);
 await studio.studioRecords.save('subject','record',file);
 await studio.studioRecords.save('subject','record',file);
 assert.deepEqual(uploads,[{path:'recipient/record/original',blob:file}]);
 assert.deepEqual(requests.slice(1).map(({op,person,asset})=>[op,person,asset]),[
  ['reserveStudioRecord','subject','record'],
  ['finishStudioRecord','subject','record'],
  ['reserveStudioRecord','subject','record'],
  ['finishStudioRecord','subject','record'],
 ]);
});

test('operator shelf restores related people after reload, and view cannot add a photo',async()=>{
 const {createFamilyRecordShelfStore}=await import('../../src/lib/familyRecordShelfData.js')
 for(const mode of ['studio','support','view']){
  const project=mode==='support'?null:'project'
  const people=['self','spouse','child'],calls=[]
  const client=createOperatorClient({mode,recipient:'owner',project},async b=>{
   calls.push(b.op)
   if(b.op==='draft')return {self:'self'}
   if(b.op==='studioRecords')return [{id:'asset',ready:true,people}]
   if(b.op==='rpc')return b.name==='family_record_shelf_for_person'?[{id:'asset',asset_type:'photo'}]:[]
   if(b.op==='reserveStudioRecord')return {path:'owner/asset/original'}
   return {}
  },()=>{},{uploadStudioRecord:async()=>calls.push('upload')})
  const store=createFamilyRecordShelfStore(client,'owner','family','self',true,client.studioRecords||client.accountRecordTools)
  const [row]=await store.load()
  assert.deepEqual(row.personIds,people)
  assert.equal(row.canEdit,mode!=='view')
  const add=store.save([{id:'new',kind:'photo',personIds:people,file:new File(['x'],'a.png',{type:'image/png'})}])
  if(mode==='view'){
   await assert.rejects(add,/閲覧専用/)
   assert(!calls.includes('reserveStudioRecord'))
  }else{
   await add
   assert.deepEqual(calls.slice(-4),['reserveStudioRecord','upload','finishStudioRecord','studioRecordRpc'])
  }
 }
})

test('linked draft relatives can open the same private record without relying on a public person row',async()=>{
 const {createFamilyRecordShelfStore}=await import('../../src/lib/familyRecordShelfData.js')
 const people=['self','spouse','child']
 for(const mode of ['studio','view']){
  const calls=[]
  const client=createOperatorClient({mode,recipient:'owner',project:'project'},async b=>{
   calls.push(b)
   if(b.op==='draft')return {self:'self'}
   if(b.op==='studioRecords')return people.includes(b.person) ? [{
    id:'asset',kind:'video',ready:true,people,title:'Family memory',caption:'Saved caption',created_at:'2026-12-25',
   }] : []
   if(b.op==='rpc')return []
   if(b.op==='attachment')return {signedUrl:'https://example.invalid/video'}
   throw Error('Unexpected request: '+b.op)
  },()=>{},{uploadStudioRecord:async()=>{throw Error('Unexpected write')}})
  for(const person of ['spouse','child','unrelated']){
   const store=createFamilyRecordShelfStore(client,'owner','family',person,true,client.studioRecords,{relatedStudio:true})
   assert.equal((await store.settings()).canEdit,false)
   const rows=await store.load()
   if(person==='unrelated'){assert.deepEqual(rows,[]);continue}
   assert.equal(rows.length,1)
   assert.equal(rows[0].canEdit,false)
   assert.equal(rows[0].memo,'Saved caption')
   assert.deepEqual(rows[0].personIds,people)
   assert.equal((await store.openVideo(rows[0])).url,'https://example.invalid/video')
   assert.equal(calls.at(-1).args.personId,person)
  }
  assert(!calls.some(b=>b.name==='family_person_record_sharing_settings'))
 }
})

test('private interview rows keep chapter position and never consume trial slots or mutate the book',async()=>{
 const {mergeInterviewRing}=await import('../../src/lib/privateInterviewRing.js')
 const answers=['A','B','B','B','B','C'].map((chapter,i)=>({chapter,id:i,book_project_id:'p'}))
 const privateRows=[1,3].map(position=>({position,project:'p',themeLabel:'B',id:'private'+position,path:'audio'}))
 const result=mergeInterviewRing(answers,privateRows)
 assert.deepEqual(result.map(r=>r.id),[0,'private1',1,'private3',2,3,4,5])
 assert.equal(result[1].visibility,'private')
 assert.equal(answers.length,6)
})
