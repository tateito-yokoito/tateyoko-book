import { studioPaperLayout } from "../lib/paperPhotoIdentity.js";
// No customer credentials, refresh tokens, local drafts or global admin client in the app frame.
export function createOperatorClient(session, send, notify, {supabaseUrl,readDailySky,uploadStudioRecord,saveDraftBookPdf} = {}) {
 const {recipient,mode,project}=session
 const canDownloadDraftBookPdf=mode==='studio'&&Boolean(project)
 const assisted=mode==='support'&&!project&&session.assisted===true
 async function voice(op,file,duration,p){
  if(!assisted)throw Error('対面収録を開始してください。')
  const type=file.type.split(';')[0].replace('audio/x-m4a','audio/mp4')
  if(!['audio/mp4','audio/webm','audio/wav'].includes(type)||!file.size||file.size>25000000)throw Error('25MB以内の録音をご利用ください。')
  const result=await call({op,p,file:file.slice(0,file.size,type),seconds:Math.max(1,Math.ceil(duration||1))})
  if(result.error||!result.data)throw Error(op==='transcribe'?'文字起こしができませんでした。録音を確認してください。':'音声を保存できませんでした。')
  return result.data
 }
 async function saveLegacyVoice(p,q,parts,data,edit,locked){
  if(!assisted||!parts.length||parts.length>5)throw Error('対面収録を確認してください。')
  const files=parts.map(({audioBlob:f})=>f.slice(0,f.size,f.type.split(';')[0].replace('audio/x-m4a','audio/mp4')))
  if(files.reduce((sum,f)=>sum+f.size,0)>25000000)throw Error('録音は合計25MB以内にしてください。')
  const out=await call({op:'legacyVoice',p,q,file:files[0],moreFiles:files.slice(1),
   seconds:Math.max(1,Math.ceil(data.duration||1)),answer:edit?.answerId,revision:edit?.revision??0,
   locked:locked===true,body:data.editedText||data.transcript,segments:parts.map(part=>part.raw)})
  if(out.error||!out.data)throw Error('録音を保存できません。制作状況と、ほかの端末で回答が変更されていないかを確認してください。')
  return out.data
 }
 const user={id:recipient,user_metadata:{}}
 const ok=data=>({data,error:null,status:200})
 const fail=message=>({data:null,error:{message},status:403})
 const blocked=()=>{const m=mode==='view'?'閲覧専用です。':'この操作は代行中に実行できません。';notify(m);return fail(m)}
 const localPatches=new Map(), covers=new Map(), relations=new Map()
 let draft=null
 const unsavedStories=new Map()
 const call=async b=>{
   try{return ok(await send(b))}
   catch{const message='権限または更新内容を確認し、画面を開き直してください。';if(['update','saveDraft','savePerson'].includes(b.op)||edits.has(b.name))notify(message);return fail(message)}
 }
 const groups=['create_family_sharing_group','manage_family_sharing_group','set_family_home_group_person']
 const recording=['family_finish_starting_chapter','family_commit_voice','family_revise_voice','save_shared_book_answer_with_lock','family_skip_question','family_theme_navigate','save_supported_story_text']
 const edits=new Set([...groups,...recording,'add_custom_story_question','create_family_tree_person_with_name_details','create_family_tree_person_with_spouse_end_reason','create_family_tree_person_with_union','family_edit_story','family_ring_update_book_story','save_book_selection','adjust_book_question'])
 // Home loads people and relationships concurrently. Resolve the subject's
 // household before overlaying private links, regardless of response order.
 const loadingPeople=new Map()
 function readPeople(family){
   if(!loadingPeople.has(family)){
     const request=call({op:'rpc',name:'read_family_tree_people',args:{input_family:family}})
       .finally(()=>loadingPeople.delete(family))
     loadingPeople.set(family,request)
   }
   return loadingPeople.get(family)
 }
 let pending
 async function current(){
   if(!project)return null
   if(!draft){
     pending??=send({op:'draft'}).finally(()=>{pending=null})
     draft=await pending
   }
   return draft
 }
 function rows(d){
  const stories=d.doc?.stories||[]
  const questions=stories.map((s,i)=>({id:s.id,book_project_id:project,sequence_order:i+5,theme_code:s.themeCode||'interview',chapter:s.themeLabel,theme_label:s.themeLabel,theme_order:s.themeOrder,text:s.question,question_text_snapshot:s.question,available:true,answered:true,status:'answered'}))
  const answers=stories.map((s,i)=>({id:s.id,question_id:s.id,user_question_id:s.id,sequence_order:i+1,book_project_id:project,subject_person_id:d.self,text:s.body,transcript_edited:s.body,selected_style:'readable',text_revision:d.revision,media:['audio','photo'].flatMap(kind=>(s[kind==='audio'?'audio':'photos']||[]).map(m=>({...m,kind})))}))
  const media_assets=answers.flatMap(a=>a.media.map(m=>({id:m.path,storage_path:m.path,asset_type:m.kind,answer_id:a.id,book_project_id:project,meta_json:{...m,book_layout:m.layout}})))
  const family_free_stories=[]
  for(const [i,ring] of (d.setup?.rings||[]).entries()){
   family_free_stories.push({id:ring.id||'ring-'+i,person_id:d.self,question_slot:ring.slot||i+1,question_text:ring.title,body:ring.body,visibility:'private',revision:d.revision})
  }
  family_free_stories.push(...unsavedStories.values())
  const family_free_story_media=[]
  return {answers,media_assets,user_questions:questions,family_free_stories,family_free_story_media}
 }
 async function attachMedia(target,file,source='book',extra={}){
  if(mode==='view'||!file?.size)throw Error('この画面は閲覧専用です。')
  if(file.size>25000000)throw Error('25MB以内のファイルを選んでください。')
  const d=await current()
  const op=source==='portrait'?'portrait':source==='cover'?'coverUpload':'media'
  const options={op,target,source,revision:d?.revision,...extra}
  if(file.type.startsWith('image/')){
   const bitmap=await createImageBitmap(file)
   const {width,height}=bitmap
   options.width=width;options.height=height
   if(file.type!=='image/jpeg'){
    const c=document.createElement('canvas');c.width=width;c.height=height
    const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,width,height);ctx.drawImage(bitmap,0,0)
    file=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.94))
   }
   bitmap.close()
  }else{
   const type=file.type.split(';')[0].replace('audio/x-m4a','audio/mp4')
   if(!['audio/mp4','audio/webm','audio/wav','audio/mpeg'].includes(type)||d&&type!=='audio/mp4')throw Error(d?'制作中はM4Aの音声を選んでください。':'対応していない音声です。')
   file=file.slice(0,file.size,type)
  }
  const out=await call({...options,file})
  if(out.error)throw Error('添付を保存できません。件数・版・権限を確認してください。')
  if(d&&op==='media')draft={...d,...out.data,locked:d.locked}
  return out.data
 }
 const uploaded=new Map()
 async function upload(bucket,path,file){
  if(mode==='view'||!file?.type.startsWith('image/'))return blocked()
  const [prefix,target]=path.split('/')
  const face=bucket==='family-person-portraits'&&prefix===recipient
  if(!face&&!(bucket==='photos'&&prefix==='book-covers'))return blocked()
  try{
   const result=await attachMedia(target,file,face?'portrait':'cover')
   uploaded.set(path,result.path)
   return ok(result)
  }catch(e){return fail(e.message)}
 }
 async function rpc(name,args={}){
  // The sky is shared by all accounts. Use the operator's own authenticated
  // client for this one RPC, with no delivery token or customer credentials.
  if(name==='get_daily_sky' && readDailySky && args.p_delivery_token==null) return readDailySky()
  if(!assisted&&recording.includes(name))return blocked()
  if(mode==='view'&&edits.has(name))return blocked()
  if(['confirm_family_home_activity','record_family_self_registration_opened'].includes(name))return fail('運営中は既読にしません')
  const d=await current()
  const id=args.input_person
  if(project&&['save_family_event','remove_family_collaborative_fact','family_collaborative_fact_scope'].includes(name)){
   if(name!=='family_collaborative_fact_scope'&&mode!=='studio')return blocked()
   return call({op:'studioRecordRpc',person:d?.self,name,args})
  }
  if(name==='write_family_profile_draft'){
   if(mode==='view')return blocked()
   if(!args.input_patch){localPatches.delete(id);return ok(null)}
   const revision=crypto.randomUUID()
   localPatches.set(id,{revision,base:args.input_base,patch:args.input_patch})
   return ok(revision)
  }
  if(name==='commit_family_profile_draft'){
   const edit=localPatches.get(id)
   if(mode==='view'||!edit||edit.revision!==args.input_revision)return blocked()
   const portrait=args.input_portrait&&Object.fromEntries(Object.entries(args.input_portrait).map(([k,v])=>[k,uploaded.get(v)]))
   if(portrait&&(!portrait.portrait_storage_path||!portrait.portrait_source_storage_path))return blocked()
   if(d){
    const p=d.people.find(v=>v.id===id)
    if(!p||edit.patch.audience)return blocked()
    const {portrait:unused,...profile}=edit.patch
    const parts=p.display_name.trim().split(/\s+/)
    const merged={...p,family_name:parts.length>1?parts.shift():'',given_name:parts.join(' '),...edit.patch}
    const label=('given_name' in edit.patch||'family_name' in edit.patch)?[merged.family_name,merged.given_name].filter(Boolean).join(' '):p.display_name
    const res=await call({op:'savePerson',revision:d.revision,payload:{base:d.base,id,name:label,profile,portrait:portrait?.portrait_storage_path,year:merged.birth_year}})
    if(res.error)return res
    draft=null;localPatches.delete(id)
    return ok({applied:Object.keys(edit.patch),pending:[]})
   }
   const res=await call({op:'profile',portrait,person:id,base:edit.base,payload:edit.patch})
   if(!res.error)localPatches.delete(id)
   return res
  }
  if(name==='family_profile_editor'){
   const person=d?.people.find(p=>p.id===id)
   if(person){
    const parts=person.display_name.trim().split(/\s+/)
    return ok({manage:true,person:{...person,family_name:parts.length>1?parts.shift():'',given_name:parts.join(' '),...person.operator_profile},base:d.revision,draft:localPatches.get(id)})
   }
   const out=await call({op:'rpc',name,args})
   if(out.data)out.data.draft=localPatches.get(id)
   return out
  }
  if(d){
   if(groups.includes(name)){
    const out=await call({op:'rpc',name,args,revision:d.revision})
    if(out.error)return out
    draft={...d,...out.data,locked:d.locked}
    return ok(true)
   }
   if(name==='family_managed'&&args.p===project)return ok(true)
   const r=rows(d)
   if(name==='family_story_sharing_choices'&&[...r.family_free_stories,d.locked,...(d.locked?.additional||[])].some(x=>x && x.id===args.input_story))
    return ok({scope:'private',configured:true,groups:[],group_ids:[]})
   if(name==='book_answer_lock_state'&&args.p===project&&r.answers.some(x=>x.id===args.target))return ok(false)
   if(name==='book_record_photos_for_preview'&&args.input_project===project)return ok([])
   if(name==='family_ring_update_book_story'&&mode==='view')return blocked()
   if(name==='family_ring_update_book_story'&&r.answers.some(x=>x.id===args.input_answer_id)){
    const a=r.answers.find(x=>x.id===args.input_answer_id)
    if(args.input_private||a.text_revision!==args.input_expected_revision)return blocked()
    const out=await call({op:'saveDraft',revision:d.revision,payload:{id:a.id,body:args.input_body}})
    if(out.error)return out
    draft={...d,...out.data,locked:d.locked}
    return ok({body:args.input_body,text_revision:draft.revision,private:false})
   }
   if(name==='get_supported_book_purchase_context'&&args.input_book_project_id===project){
    const result=await call({op:'rpc',name,args})
    if(result.error && mode==='studio')return ok({subject_name:d.name,title:d.doc.title,purchased_edition_v2:d.purchasedEdition})
    if(result.error)return result
    return ok({...result.data,subject_name:d.name,title:d.doc.title,purchased_edition_v2:result.data?.purchased_edition_v2 ?? d.purchasedEdition})
   }
   if(name==='book_visible_content_states'&&args.p===project)return ok([])
   if(name==='family_journey'&&args.p===project)return ok({project_id:project,role:'subject',person_id:d.self,name:d.name,subject_name:d.name,can_produce:true,access:{paid:true,can_create:true,main_started_at:true,production_started_at:true},questions:r.user_questions,answers:r.answers})
   if(name==='family_list_workspaces')return ok([{project_id:project,role:'subject',person_id:d.self,name:d.name,subject_name:d.name}])
   if(name==='book_story_text_edit_context'&&args.p===project)return ok(r.answers.find(a=>a.id===args.target))
   if(name==='family_edit_story'&&args.p===project){
    if(r.answers.find(a=>a.id===args.answer_id)?.text!==args.expected?.body)return blocked()
    const out=await call({op:'saveDraft',revision:d.revision,payload:{id:args.answer_id,body:args.body}})
    if(!out.error)draft={...d,...out.data,locked:d.locked}
    return out
   }
   if(name==='save_book_selection'&&args.input_project_id===project){
    const result=await call({op:'saveDesign',revision:args.input_expected_revision,payload:{ids:args.input_answer_ids}})
    if(result.error)return result
    draft={...d,...result.data}
    return ok({revision:draft.revision,answer_ids:draft.doc.ids})
   }
   if(name==='get_book_work'&&args.input_project_id===project)return ok({revision:d.revision,answer_ids:d.doc.ids||r.answers.map(a=>a.id)})
   if(['list_family_sharing_groups','list_family_home_groups'].includes(name)&&args.input_family===d.familyId)return ok((d.setup?.groups||[]).map((g,i)=>({id:String(i+1),name:g.name,is_initial:!i,person_ids:g.ids,is_admin:true,members:[{id:recipient,name:d.name,is_admin:true}]})))
  }
  const out=d&&name==='read_family_tree_people'
    ?await readPeople(args.input_family):await call({op:'rpc',name,args})
  if(name==='read_family_tree_people'&&!out.error){

   if(d&&out.data.some(p=>p.id===d.self)){
    d.familyId=args.input_family
    const live=new Map(out.data.map(p=>[p.id,p]))
    return ok(d.people.map(p=>({...live.get(p.id),...p,...p.operator_profile,...(d.setup?.portraits?.[p.id]?{portrait_storage_path:d.setup.portraits[p.id],portrait_source_storage_path:d.setup.portraits[p.id]}:{}),family_id:d.familyId})))
   }
  }
  if(d&&name==='family_home_growth'&&out.data?.graph?.people?.some(p=>p.id===d.self)){
   const stats=out.data.stats
   stats.stories={...stats.stories,total:(stats.stories?.total||0)+rows(d).answers.length+(d.locked?1+(d.locked.additional?.length||0):0)}
   stats.people={...stats.people,total:d.people.length}
  }
  return out
 }
 function from(name){
  const filters=[],orders=[]
  let single=false,limit=Infinity,payload,invalid=false,insert=false
  async function execute(){
   const d=await current()
   if(invalid)return blocked()
   if(payload){
    if(mode==='view')return blocked()
    const id=filters.find(([k])=>k==='id')?.[1]
    if(name==='book_cover_settings'){
     payload={...payload}
     for(const key of ['cover_photo_path','premium_cover_photo_path']){
      if(uploaded.has(payload[key]))payload[key]=uploaded.get(payload[key])
     }
     const pid=payload.book_project_id
     if(!covers.has(pid))return blocked()
     if(d){
      if(pid!==project)return blocked()
      const out=await call({op:'saveDesign',revision:d.revision,payload})
      if(out.error)return out
      draft={...d,...out.data,locked:d.locked};return ok(payload)
     }
     const out=await call({op:'cover',payload,expected:covers.get(pid)})
     if(!out.error){covers.set(pid,out.data[0].updated_at);if(single)out.data=out.data[0]}
     return out
    }
    if(d&&name==='family_free_stories'){
     if(insert){
      if(payload.person_id!==d.self||rows(d).family_free_stories.some(x=>x.question_slot===payload.question_slot))return blocked()
      const key=crypto.randomUUID()
      unsavedStories.set(key,{...payload,id:key,body:'',revision:d.revision,visibility:'private'})
      return ok(null)
     }
     const story=rows(d).family_free_stories.find(x=>x.id===id)
     if(!story||id===d.locked?.id||payload.revision!==d.revision+1||!payload.body?.trim())return blocked()
     const out=await call({op:'ring',revision:d.revision,payload:{id,title:story.question_text,slot:story.question_slot,body:payload.body}})
     if(out.error)return out
     draft={...d,...out.data,locked:d.locked}
     unsavedStories.delete(id)
     return ok(rows(draft).family_free_stories.find(x=>x.id===id))
    }
    if(insert&&name==='family_free_stories'&&!d)return call({op:'newStory',payload})
    if(!d&&name==='family_person_relations'){
     if(!insert&&!relations.has(id))return blocked()
     const out=await call({op:'relation',relation:insert?null:id,expected:relations.get(id),payload})
     if(!out.error){for(const r of out.data)relations.set(r.id,r);if(single)out.data=out.data[0]}
     return out
    }
    if(d){
     const person=d.people.find(p=>p.id===id)
     if(name!=='persons'||!person||Object.keys(payload).some(k=>!['display_name','family_name','given_name','birth_year','birth_month','birth_day','birth_historical_date'].includes(k)||k.startsWith('birth_')&&k!=='birth_year'&&payload[k]!=null))return blocked()
     const out=await call({op:'savePerson',revision:d.revision,payload:{id,base:d.base,name:payload.display_name??person.display_name,year:payload.birth_year===undefined?person.birth_year:payload.birth_year}})
     if(out.error)return out
     draft=null;return ok({id})
    }
    const out=await call({op:'update',name,filters,payload})
    if(!out.error&&single)out.data=out.data[0]
    return out
   }
   if(d&&['family_ring_story_media','video_stories','book_answer_photo_drafts'].includes(name)&&filters.some(([k,v])=>['answer_id','source_answer_id','book_project_id'].includes(k)&&[v].flat().every(id=>id===project||(d.doc?.stories||[]).some(x=>x.id===id))))return ok(single?null:[])
   const extras=d?rows(d)[name]:null
   const ids=extras?new Set(extras.map(r=>r.id)):null
   const scoped=extras&&filters.some(([k,v])=>k==='book_project_id'&&v===project||k==='answer_id'&&[v].flat().every(id=>(d.doc?.stories||[]).some(x=>x.id===id))||['id','answer_id','story_id'].includes(k)&&[v].flat().every(id=>extras.some(r=>r[k]===id)))
   const out=scoped?ok([]):await call({op:'select',name,filters})
   if(out.error)return out
   let data=out.data
   if(name==='family_person_relations')for(const row of data)relations.set(row.id,row)
   if(name==='book_cover_settings'){
    const pid=filters.find(([k])=>k==='book_project_id')?.[1]
    if(pid)covers.set(pid,data[0]?.updated_at??null)
    if(d&&project===pid)data=[{...d.doc.coverSettings,book_project_id:pid,title:d.doc.title,subtitle:d.doc.subtitle,footer_text:d.doc.footerText,cloth_color:d.doc.coverSettings?.cloth_color ?? d.doc.color,cover_photo_path:d.doc.coverPath,cover_photo_transform:d.doc.transform,paper_layout:studioPaperLayout(d.doc,project)}]
   }
   if(d&&name==='family_person_relations'){
    const family=filters.find(([key,,type])=>key==='family_id'&&type==='eq')?.[1]
    if(family&&family!==d.familyId){
     const people=await readPeople(family)
     if(people.error)return people
     if(people.data.some(p=>p.id===d.self))d.familyId=family
    }
    if(family&&family===d.familyId){
     const links=new Map(data.map(edge=>[edge.id,edge]))
     const add=edge=>{
      const row={...edge,family_id:family}
      if(!links.has(row.id)&&filters.every(([k,v,type])=>type==='in'?v.includes(row[k]):row[k]===v))
       links.set(row.id,row)
     }
     for(const edge of d.relations||[])add(edge)
     for(const person of d.people){
      for(const edge of person.tree_links||[])add(edge)
      if(person.new!=='yes'||!['parent','child','spouse'].includes(person.role))continue
      add({id:person.id,person_a_id:person.role==='parent'?person.id:d.self,
       person_b_id:person.role==='parent'?d.self:person.id,
       relation_type:person.role==='spouse'?'spouse':'parent_child'})
     }
     data=[...links.values()]
    }
   }
   if(extras)data=data.filter(row=>!ids.has(row.id)).concat(extras.filter(row=>filters.every(([k,v,kind])=>kind==='in'?v.includes(row[k]):row[k]===v)))
   for(const [key,asc] of orders.reverse())data.sort((a,b)=>(a[key]<b[key]?-1:a[key]>b[key]?1:0)*(asc?1:-1))
   return {...ok(single?data[0]??null:data.slice(0,limit)),count:data.length}
  }
  const q={select:()=>q,eq:(k,v)=>{filters.push([k,v,'eq']);return q},in:(k,v)=>{filters.push([k,v,'in']);return q},is:(k,v)=>{filters.push([k,v,'is']);return q},
   not:(k,op,v)=>{filters.push([k,v,'not']);return q},order:(k,o)=>{orders.push([k,o?.ascending!==false]);return q},limit:n=>{limit=n;return q},
   single:()=>{single=true;return q},maybeSingle:()=>q.single(),update:v=>{payload=v;return q},
   insert:v=>{insert=true;invalid=!['family_person_relations','family_free_stories'].includes(name);payload=v;return q},upsert:v=>{invalid=name!=='book_cover_settings';payload=v;return q},delete:()=>{invalid=true;return q},
   then:(resolve,reject)=>execute().then(resolve,reject)}
  return q
 }
 const createSignedUrl=(bucket,path)=>call({op:'sign',bucket,path:uploaded.get(path)||path})
 async function download(bucket,path){
  const signed=await createSignedUrl(bucket,path)
  if(signed.error)return signed
  const response=await fetch(signed.data.signedUrl)
  return response.ok?ok(await response.blob()):fail('読み込めません')
 }
 const recordTools=uploadStudioRecord ? {
  support:!project,
  async birthRecords(person){
   const result=await call({op:'studioBirthRecords',person});
   if(result.error)throw Error(result.error.message);
   return result.data;
  },
  async unlinkBirth(person,asset){
   const result=await call({op:'studioUnlinkBirth',person,asset});
   if(result.error)throw Error(result.error.message);
  },
  async load(person){
   const result=await call({op:'studioRecords',person})
   if(result.error)throw Error(result.error.message)
   return result.data
  },
  async rpc(person,name,args){
   const result=await call({op:'studioRecordRpc',person,name,args})
   if(result.error)throw Error(result.error.message)
   return result.data
  },
  async details(person,asset){
   const result=await call({op:'studioRecordDetails',person,asset})
   if(result.error)throw Error(result.error.message)
   return result.data
  },
  async media(person,id,original=false){
   const result=await call({op:'attachment',args:{kind:'person-record',personId:person,id,original}})
   if(result.error)throw Error(result.error.message)
   return result.data.signedUrl
  },
  async adjust(person,asset,adjustment,file){
   if(mode!=='studio')throw Error('閲覧専用です。')
   const mime=file.type.split(';')[0].trim().toLowerCase()
   const reservation=await call({op:'reserveStudioAdjustment',person,asset,adjustment,mime,size:file.size})
   if(reservation.error)throw Error('補正した写真を保存できませんでした。')
   if(!reservation.data.uploaded)await uploadStudioRecord(reservation.data.path,file)
   const result=await call({op:'finishStudioAdjustment',person,asset,adjustment})
   if(result.error)throw Error('補正した写真を確認できませんでした。')
  },
  async save(person,asset,file,commonForm=false){
   if(mode!=='studio'&&mode!=='support')throw Error('閲覧専用です。')
   const mime=file.type.split(';')[0].trim().toLowerCase()
   const title=file.name.replace(/\.[^./]+$/,'').trim()
   const reservation=await call({op:'reserveStudioRecord',person,asset,title,mime,size:file.size,commonForm})
   if(reservation.error)throw Error('写真・動画をお預かりできませんでした。制作状況を確認してください。')
   try {
    if(!reservation.data.uploaded)await uploadStudioRecord(reservation.data.path,file)
   }catch{
    throw Error('写真・動画を送れませんでした。選んだファイルからもう一度お試しください。')
   }
   const saved=await call({op:'finishStudioRecord',person,asset})
   if(saved.error)throw Error('保存を確認できませんでした。選んだファイルからもう一度お試しください。')
   return saved.data
  }
 }:null
 return {operator:mode,canDownloadDraftBookPdf,saveDraftBookPdf:canDownloadDraftBookPdf?saveDraftBookPdf:undefined,
 async privateInterviewRing(person){
  const d=await current()
  if(!d?.locked || d.self!==person)return []
  return [d.locked,...(d.locked.additional||[])].map(({id,title,body,path,themeLabel,position})=>
    ({id,title,body,path,project,themeLabel,position:position||1}))
 },studioRecords:project?recordTools:null,accountRecordTools:project?null:recordTools,supabaseUrl,assisted,saveLegacyVoice,transcribe:(file,seconds)=>voice("transcribe",file,seconds),reserveVoice:(p,file,seconds)=>voice("voiceUpload",file,seconds,p),attachMedia,from,rpc,auth:{getSession:async()=>ok({session:{user}}),getUser:async()=>ok({user}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:blocked,updateUser:blocked},
  storage:{from:bucket=>({createSignedUrl:path=>createSignedUrl(bucket,path),download:path=>download(bucket,path),upload:(path,file)=>upload(bucket,path,file),remove:blocked})},
  functions:{async invoke(name,{body}={}){
   if(name==='create-commerce-v2-additional-checkout'&&body?.action==='completion_quote'){
    if(mode!=='studio'||!project||body.projectId!==project)return blocked()
    return call({op:'completionQuote',projectId:project,standardExtraCount:body.standardExtraCount,
      premiumExtraCount:body.premiumExtraCount})
   }
   if(name==='suggest-book-cover'){
    if(mode!=='studio'||!project||body?.bookProjectId!==project)return blocked()
    return call({op:'coverSuggestions',projectId:project})
   }
   if(name==='book-pdf'){
    if(!canDownloadDraftBookPdf||body?.projectId!==project)return blocked()
    try{return ok(await send({op:'draftBookProof',projectId:project,edition:body.edition}))}
    catch(error){return {data:null,error}}
   }
   if(name==='story-request'&&body?.action==='list_included'&&body.bookProjectId)
    return call({op:'included',p:body.bookProjectId})
   if(name==='read-family-story-attachment'){
    const d=await current()
    if(d?.locked?.id===body.id)return download('audio',d.locked.path)
    const signed=await call({op:'attachment',args:body})
    if(signed.error)return signed
    const res=await fetch(signed.data.signedUrl)
    if(res.ok)return ok(await res.blob())
   }
   return fail('代行中は利用できません')
  }}}
}
