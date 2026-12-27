function hasMediaHeader(bytes:Uint8Array, mime:string) {
  const at = (offset:number, ...pattern:number[]) => pattern.every((value, index) => bytes[offset + index] === value);
  const tag = (offset:number, value:string) => at(offset, ...Array.from(value, character => character.charCodeAt(0)));
  switch (mime) {
    case 'image/jpeg': return at(0, 0xff, 0xd8, 0xff);
    case 'image/png': return at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case 'image/webp': return tag(0, 'RIFF') && tag(8, 'WEBP');
    case 'audio/wav':
    case 'audio/x-wav': return tag(0, 'RIFF') && tag(8, 'WAVE');
    case 'audio/ogg': return tag(0, 'OggS');
    case 'audio/webm':
    case 'video/webm': return at(0, 0x1a, 0x45, 0xdf, 0xa3);
    case 'audio/mpeg': return tag(0, 'ID3') || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
    case 'audio/aac': return bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0;
    case 'video/quicktime': return ['ftyp', 'moov', 'mdat', 'wide'].some(atom => tag(4, atom));
    case 'audio/mp4':
    case 'video/mp4': return tag(4, 'ftyp');
    default: return false;
  }
}

import postgres from 'npm:postgres@3.4.7'
import {createClient} from 'npm:@supabase/supabase-js@2.50.0'
import {draftPdfError,renderDraftBookProof} from '../book-pdf/draft-proof.ts'

import {suggestCoverFromStories} from '../_shared/book-cover-suggestions.ts'
import {calculateCommerceV2CompletionQuote} from '../_shared/commerce-v2.ts'

const url=Deno.env.get('SUPABASE_URL')!
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Cache-Control':'no-store'}
const json=(v:unknown,status=200)=>Response.json(v,{headers,status})
const db=postgres(Deno.env.get('SUPABASE_DB_URL')!,{prepare:false,max:3,idle_timeout:10,connect_timeout:6})
function check(ok:unknown){if(!ok)throw Error('denied')}
const tables=new Set(('book_answer_photo_drafts persons user_person_links family_person_relations family_relation_suggestions family_person_profile_facts family_free_stories family_free_story_media family_ring_story_media family_timeline_photos book_projects answers questions user_questions media_assets video_stories voice_publications book_cover_settings').split(' '))
const read=new Set(('family_story_sharing_choices family_place_access_allowed book_answer_lock_state family_timeline_publication_options family_record_timeline_status family_managed family_voice_edit_context family_profile_editor get_family_profile_portrait list_family_sharing_groups family_profile_edit_permissions get_supported_book_purchase_context list_family_place_households list_family_household_picker_registered_people read_family_tree_people read_family_tree_participants list_family_home_groups read_own_family_relation_inputs family_home_growth list_supported_story_projects family_journey family_list_workspaces list_family_timeline_with_people list_contextual_family_place_person_books list_family_place_person_books family_ring_trial_unlinked family_ring_delegated_book_answers family_ring_edited_stories family_ring_mirrored_answers family_ring_delegated_answer_media get_book_work book_story_text_edit_context book_question_preparation_allowed book_visible_content_states book_story_deletion_allowed family_person_record_sharing_settings family_person_ring_area family_person_bookshelf_area family_person_timeline_area family_record_shelf_for_person list_family_record_timeline list_family_event_records list_family_profile_event_records book_record_photos_for_preview').split(' '))
const groups=['create_family_sharing_group','manage_family_sharing_group','set_family_home_group_person']
 const recording=['family_finish_starting_chapter','family_commit_voice','family_revise_voice','save_shared_book_answer_with_lock','family_skip_question','family_theme_navigate','save_supported_story_text']
 const edits=new Set([...groups,...recording,'add_custom_story_question','create_family_tree_person_with_name_details','create_family_tree_person_with_spouse_end_reason','create_family_tree_person_with_union','family_edit_story','family_ring_update_book_story','save_book_selection','adjust_book_question'])
const fields=new Set(('display_name family_name given_name family_name_kana given_name_kana maiden_name maiden_name_kana birth_year birth_month birth_day birth_time birth_historical_date is_deceased death_year death_month death_day death_historical_date notes gender').split(' '))
async function identity(tx:any,id:string){
 // Transaction-local RLS context. Never issue a bearer token for the subject.
 await tx`select set_config('request.jwt.claims',${JSON.stringify({sub:id,role:'authenticated'})},true), set_config('request.jwt.claim.sub',${id},true)`
 await tx`set local role authenticated`
}
const studioRecordWrites=new Set([
 'save_family_record_shelf_with_scope','save_family_records_with_event','remove_authored_family_record',
 'save_family_event','remove_family_collaborative_fact',
])
const studioRecordReads=new Set(['family_record_asset_sharing_settings','family_collaborative_fact_scope'])
async function permittedRpc(tx:any,name:string,args:any){
 check(read.has(name)||edits.has(name))
 const specs=await tx`select proargnames names,pronargs n,proretset multiple,oidvectortypes(proargtypes) types from pg_proc where pronamespace='public'::regnamespace and proname=${name}`
 const keys=Object.keys(args)
 const spec=specs.find((s:any)=>s.n===keys.length && keys.every(k=>s.names.includes(k)))
 check(spec)
 const types=spec.types.split(', ').filter(Boolean)
 check(types.every((t:string)=>/^(uuid|integer|smallint|text|boolean|bigint)(\[\])?$/.test(t)))
 const values=types.map((_:string,i:number)=>args[spec.names[i]])
 const call='public.'+name+'('+types.map((t:string,i:number)=>'$'+(i+1)+'::'+t).join(',')+')'
 const [row]=await tx.unsafe(spec.multiple?'select coalesce(jsonb_agg(to_jsonb(t)),\'[]\') v from '+call+' t':'select to_jsonb('+call+') v',values)
 return row.v
}
async function studioRecordRpc(tx:any,name:string,a:any) {
 let rows;
 switch(name){
  case 'save_family_record_shelf_with_scope':
   rows=await tx`select public.save_family_record_shelf_with_scope(
     ${tx.json(a.input_records)},array(select value::uuid from jsonb_array_elements_text(${tx.json(a.input_people)})),${a.input_person}) v`;
   break;
  case 'save_family_records_with_event':
   rows=await tx`select public.save_family_records_with_event(
     ${a.input_person},array(select value::uuid from jsonb_array_elements_text(${tx.json(a.input_people)})),
     ${tx.json(a.input_records)},${tx.json(a.input_event)}) v`;
   break;
  case 'save_family_event':
   rows=await tx`select public.save_family_event(
     input_person=>${a.input_person}::uuid,
     input_people=>array(select value::uuid from jsonb_array_elements_text(${tx.json(a.input_people)})),
     input_fact=>${a.input_fact}::uuid,input_kind=>${a.input_kind}::text,input_label=>${a.input_label}::text,
     input_year=>${a.input_year}::integer,input_month=>${a.input_month}::smallint,input_day=>${a.input_day}::smallint,
     input_detail=>${a.input_detail}::text,input_scope=>'private'::text,input_groups=>'{}'::uuid[],
     input_show=>${a.input_show}::boolean) v`;
   break;
  case 'remove_authored_family_record':
   rows=await tx`select public.remove_authored_family_record(${a.input_asset}) v`;
   break;
  case 'remove_family_collaborative_fact':
   rows=await tx`select public.remove_family_collaborative_fact(${a.input_fact}) v`;
   break;
  case 'family_record_asset_sharing_settings':
   rows=await tx`select public.family_record_asset_sharing_settings(${a.input_asset}) v`;
   break;
  case 'family_collaborative_fact_scope':
   rows=await tx`select public.family_collaborative_fact_scope(${a.input_fact}) v`;
   break;
  default: throw Error('denied');
 }
 return rows[0]?.v;
}
const studioRecordBucket='family-record-media'
const recordMime=/^(image\/(jpeg|png|webp)|video\/(mp4|quicktime|webm))$/
const recordUuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
async function readStudioMediaPrefix(path:string){
 const secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
 const storagePath=[studioRecordBucket,...path.split('/')].map(encodeURIComponent).join('/')
 const response=await fetch(url+'/storage/v1/object/authenticated/'+storagePath,{
  headers:{apikey:secret,Authorization:'Bearer '+secret,Range:'bytes=0-31'},signal:AbortSignal.timeout(4500)
 })
 if(!response.ok||!response.body){await response.body?.cancel();throw Error('media')}
 const reader=response.body.getReader(),prefix=new Uint8Array(32)
 let length=0
 try{
  while(length<prefix.length){
   const {value,done}=await reader.read()
   if(done)break
   const part=value.subarray(0,prefix.length-length)
   prefix.set(part,length);length+=part.length
  }
 }finally{await reader.cancel().catch(()=>{})}
 return prefix.subarray(0,length)
}
async function request(actor:string,b:any,put:any){
 return db.begin(async tx=>{
  await tx`set local statement_timeout='8s'`
  const [admin]=await tx`select role from public.admin_users where user_id=${actor} and is_active and role in ('owner','operator') for share`
  check(admin)
  if(b.op==='open'){
   check(['support','studio','view'].includes(b.mode)&&actor!==b.account)
   const [user]=await tx`select id from auth.users where id=${b.account} and deleted_at is null and is_anonymous is false and not exists(select from public.admin_users where user_id=${b.account} and is_active)`
   check(user && user.id!==actor)
   const drafts=await tx`select project,stage from book_studio.drafts where account=${user.id} and stage<>'released'`
   const project=b.project||null
   check(b.mode==='view'||(b.mode==='studio'?drafts.some(d=>d.project===project&&d.stage==='editing'):!drafts.length))
   check(project ? b.mode!=='support'&&drafts.some(d=>d.project===project) : b.mode!=='studio')
   const [s]=await tx`insert into book_studio.operator_sessions(actor,recipient,mode,project) values(${actor},${user.id},${b.mode},${project}) returning id,recipient,mode,project,expires`
   if(b.assisted===true){
    check(s.mode==='support'&&!s.project)
    await tx`insert into book_studio.operator_log(session_id,action) values(${s.id},'start-assisted')`
   }
   return {...s,assisted:b.assisted===true}
  }
  const [s]=await tx`select * from book_studio.operator_sessions where id=${b.id} and actor=${actor} and closed is null and expires>now() for update`
  check(s)
  if(b.op==='close'){await tx`update book_studio.operator_sessions set closed=now() where id=${s.id}`;return true}
  const {op,name,args:a={},filters=[],payload}=b
  const writing=['legacyVoice','transcribe','voiceUpload','media','portrait','coverUpload'].includes(op)||op==='ring'||op==='newStory'||op==='cover'||op==='relation'||op==='profile'||op==='update'||op==='rpc'&&edits.has(name)
  if(writing)check(s.mode!=='view')
  if(s.mode==='support')check(!(await tx`select 1 from book_studio.drafts where account=${s.recipient} and stage<>'released'`).length)
  const audit=async(action:string,resource:string|null=null,previous:any=null)=>{
   await tx`insert into book_studio.operator_log(session_id,action,resource,previous) values(${s.id},${action},${resource},${previous?tx.json(previous):null})`
  }
  const sessionVoice=op==='legacyVoice'||op==='voiceUpload'||op==='transcribe'||op==='rpc'&&recording.includes(name)||op==='media'&&b.voice
  if(sessionVoice){
   check(s.mode==='support'&&!s.project&&(await tx`select 1 from book_studio.operator_log where session_id=${s.id} and action='start-assisted'`).length)
   if(op==='transcribe'){
    check(b.audio&&['audio/webm','audio/mp4','audio/wav'].includes(b.file.type))
    const [usage]=await tx`select count(*)::int n from book_studio.operator_log where session_id=${s.id} and action='transcribe'`
    check(usage.n<30)
    await audit('transcribe');return true
   }
   if(op==='rpc'&&['family_commit_voice','family_revise_voice','save_shared_book_answer_with_lock'].includes(name)){
    const wrapped=name==='save_shared_book_answer_with_lock'
    if(wrapped)check(['family_voice','text'].includes(a.operation)&&!a.photos?.length)
    if(!wrapped||a.operation==='family_voice'){
     const ids=(wrapped?a.payload:a).uploads
     check(Array.isArray(ids)&&ids.length>=1&&ids.length<=5)
     const [allowed]=await tx`select count(distinct resource)::int n from book_studio.operator_log where session_id=${s.id} and action='voiceUpload' and resource=any(${ids}::uuid[])`
     check(allowed.n===ids.length)
    }
   }
  }
  if(name==='manage_family_sharing_group')check(a.input_action==='rename'&&a.input_user===null)
  if(op==='completionQuote'){
   check(s.mode==='studio'&&s.project&&b.projectId===s.project)
   const [draft]=await tx`select project from book_studio.drafts
     where project=${s.project} and account=${s.recipient} and stage='editing'`
   check(draft)
   const catalog=await tx`select product_code,amount_jpy,currency,tax_included,is_active
     from public.commerce_products where product_code in ('standard_extra_v2','premium_extra_v2')`
   const quote=calculateCommerceV2CompletionQuote(b.standardExtraCount,b.premiumExtraCount,
     catalog.map(row=>({product_code:row.product_code,amount_jpy:Number(row.amount_jpy),currency:row.currency,
       tax_included:row.tax_included,is_active:row.is_active})))
   return {success:true,quote:{amount_total:quote.totalJpy,lines:quote.lines.map(line=>({
     product_code:line.productCode,unit_amount_jpy:line.unitAmountJpy
   }))}}
  }
  if(op==='coverSuggestions'){
   check(s.mode==='studio'&&s.project&&b.projectId===s.project)
   const [draft]=await tx`select doc from book_studio.drafts
     where project=${s.project} and account=${s.recipient} and stage='editing' for share`
   check(draft)
   const stories=(draft.doc.stories||[]).filter((story:any)=>!story.answer_personal_only&&story.access_override!=='private_forever')
   const byId=new Map(stories.map((story:any)=>[story.id,story.body]))
   const ids=draft.doc.ids||stories.map((story:any)=>story.id)
   const [usage]=await tx`select count(*)::int n from book_studio.operator_log where session_id=${s.id} and action='coverSuggestions'`
   check(usage.n<30)
   await audit('coverSuggestions',s.project)
   return ids.map((id:string)=>byId.get(id)).filter((text:unknown)=>typeof text==='string')
  }
  if(op==='draftBookProof'){
   check(s.mode==='studio'&&s.project&&b.projectId===s.project)
   const [draft]=await tx`select doc from book_studio.drafts
    where project=${s.project} and account=${s.recipient} and stage='editing' for share`
   check(draft)
   const stories=draft.doc.stories||[]
   const answerIds=draft.doc.ids||stories.map((story:any)=>story.id)
   const photoRows=stories.flatMap((story:any)=>(story.photos||[])
    .filter((photo:any)=>typeof photo.path==='string'&&photo.path.startsWith('interview-work/'+s.project+'/'))
    .map(({path}:any)=>({id:path,answer_id:story.id,asset_type:'photo',storage_path:path})))
   await audit('draftBookProof',s.project)
   return {projectId:s.project,work:{answer_ids:answerIds},photoRows}
  }
  if(op==='included'){
   check(!s.project||s.project===b.p)
   const [owned]=await tx`select id from public.book_projects where id=${b.p} and owner_user_id=${s.recipient}`
   check(owned)
   return await tx`select a.id,a.responder_name as "responderName",coalesce(r.relationship_label,'') as relationship,
     a.source_question_id as "sourceUserQuestionId",a.prompt_snapshot as question,a.current_text as body,a.photo_paths
     from public.theme_memory_requests r join public.theme_memory_answer_records a on a.request_id=r.id
     where r.book_project_id=${b.p} and r.link_token_hash is not null and a.publication_status='included'
       and a.consent_at is not null order by r.created_at,a.created_at`
  }
  if(!s.project && ['studioRecords','reserveStudioRecord','finishStudioRecord','studioRecordRpc','studioRecordDetails'].includes(op)){
   const [owner]=await tx`select p.family_id from public.persons p
     join public.families f on f.id=p.family_id and f.owner_user_id=${s.recipient}
     join public.user_person_links l on l.person_id=p.id and l.user_id=${s.recipient} and l.role='self'
     where p.id=${b.person}`
   check(owner)
   if(op==='studioRecords'){
    return await tx`select a.id,a.ready,a.asset_type as kind,exists(select from book_studio.support_uploads where asset_id=a.id) editable,
      array(select person_id from public.family_record_people where record_id=a.id) people
      from public.family_record_assets a where a.owner_user_id=${s.recipient} and a.family_id=${owner.family_id}
      and not a.studio_pending and a.ready and a.removed_at is null
      and exists(select from public.family_record_people where record_id=a.id and person_id=${b.person})`
   }
   check(s.mode==='support')
   if(op==='studioRecordRpc'||op==='studioRecordDetails'){
    const ids=op==='studioRecordDetails'?[b.asset]:a.input_records?.map((r:any)=>r.id)
    check(Array.isArray(ids)&&ids.length>0&&ids.length<=100&&ids.every((id:any)=>typeof id==='string'&&recordUuid.test(id)))
    const allowed=await tx`select a.id,a.adjustment_id,a.timeline_person_id from public.family_record_assets a
      join book_studio.support_uploads u on u.asset_id=a.id and u.verified_at is not null
      where a.id in ${tx(ids)} and a.owner_user_id=${s.recipient} and a.family_id=${owner.family_id}
      and not a.studio_pending and a.removed_at is null and (a.ready or u.session_id=${s.id}) for update of a`
    check(allowed.length===ids.length)
    if(op==='studioRecordDetails')return {...allowed[0],family_record_people:await tx`select person_id from public.family_record_people where record_id=${b.asset}`}
    check(name==='save_family_record_shelf_with_scope'&&a.input_person===b.person&&Array.isArray(a.input_people)
       &&a.input_people.includes(b.person)&&a.input_people.length<=100)
    const persons=await tx`select id from public.persons where family_id=${owner.family_id} and id in ${tx(a.input_people)}`
    check(persons.length===a.input_people.length)
    a.input_records=a.input_records.map((r:any)=>({...r,sharing:{scope:'private',groupIds:[],individual:true}}))
    await identity(tx,s.recipient)
    const result=await studioRecordRpc(tx,name,a)
    await tx`reset role`
    for(const id of ids)await audit('support-save-record',id)
    return result
   }
   check(typeof b.asset==='string'&&recordUuid.test(b.asset))
   const path=s.recipient+'/'+b.asset+'/original'
   const [pending]=await tx`select u.* from book_studio.support_uploads u join public.family_record_assets a on a.id=u.asset_id
     where u.session_id=${s.id} and u.asset_id=${b.asset} and a.family_id=${owner.family_id}
       and a.owner_user_id=${s.recipient} and a.removed_at is null and not a.studio_pending for update of a`
   const [obj]=await tx`select id,version,metadata from storage.objects where bucket_id=${studioRecordBucket} and name=${path}`
   if(op==='reserveStudioRecord'){
    check(typeof b.mime==='string'&&recordMime.test(b.mime)&&b.mime.startsWith('image/')&&Number.isSafeInteger(b.size)&&b.size>0&&b.size<=30000000)
    if(pending)check(pending.mime===b.mime&&Number(pending.expected_size)===b.size)
    else{
     check(!obj)
     await tx`insert into public.family_record_assets(id,owner_user_id,family_id,asset_type)
       values(${b.asset},${s.recipient},${owner.family_id},'photo')`
     await tx`insert into book_studio.support_uploads(asset_id,session_id,mime,expected_size)
       values(${b.asset},${s.id},${b.mime},${b.size})`
     await audit(op,b.asset)
    }
    return {path,uploaded:!!obj}
   }
   check(pending&&obj&&Number(obj.metadata?.size)===Number(pending.expected_size)&&obj.metadata?.mimetype===pending.mime)
   if(!pending.verified_at){
    check(hasMediaHeader(await readStudioMediaPrefix(path),pending.mime))
    const [inspection]=await tx`select public.family_storage_confirm_upload_inspection(${obj.id},${obj.version}) verified`
    check(inspection.verified)
    await tx`select family_private.commit_family_media_reference(${studioRecordBucket},${path})`
    await tx`update book_studio.support_uploads set verified_at=now() where asset_id=${b.asset}`
    await audit(op,b.asset)
   }
   return {id:b.asset,kind:'photo'}
  }
  if(s.project){
   const [d]=await tx`select * from book_studio.drafts where project=${s.project} and account=${s.recipient} and stage<>'released' for update`
   check(d)
   if(op==='rpc'&&name==='read_family_tree_participants'){
    const [book]=await tx`select family_id from public.book_projects
      where id=${d.project} and owner_user_id=${d.account} and subject_person_id=${d.subject}`
    check(book?.family_id&&book.family_id===a.input_family)
   }
   await tx`select set_config('book_studio.record_session',${s.id},true)`
   if(op==='studioBirthRecords'||op==='studioUnlinkBirth'){
    check(recordUuid.test(b.person))
    const [book]=await tx`select family_id from public.book_projects where id=${d.project}`
    const [live]=await tx`select id from public.persons where id=${b.person} and family_id=${book.family_id}`
    check(live || d.family_setup?.people?.some((p:any)=>p.id===b.person))
    if(op==='studioBirthRecords')return await tx`select a.id,'birth-year' profile_event,a.asset_type,a.title,a.caption
      from book_studio.record_uploads u join public.family_record_assets a on a.id=u.asset_id
      where u.project=${d.project} and u.birth_person_id=${b.person} and u.verified_at is not null
        and a.studio_pending and a.ready and a.removed_at is null order by a.created_at,a.id`
    check(s.mode==='studio'&&d.stage==='editing'&&recordUuid.test(b.asset))
    await tx`update book_studio.record_uploads set birth_person_id=null
      where project=${d.project} and birth_person_id=${b.person} and asset_id=${b.asset}`
    await audit(op,b.asset)
    return true
   }
   if(op==='studioRecordRpc'||op==='studioRecordDetails'){
    check(b.person===d.subject)
    const write=studioRecordWrites.has(name)
    check(op==='studioRecordDetails'||write||studioRecordReads.has(name))
    if(write)check(s.mode==='studio'&&d.stage==='editing')
    const requiredAssets=op==='studioRecordDetails'?[b.asset]:a.input_records?.map((row:any)=>row.id)||(a.input_asset?[a.input_asset]:[])
    check(Array.isArray(requiredAssets)&&requiredAssets.length<=100&&requiredAssets.every((id:any)=>typeof id==='string'&&recordUuid.test(id)))
    if(requiredAssets.length){
     const allowed=await tx`select a.id from public.family_record_assets a join book_studio.record_uploads u on u.asset_id=a.id
       where u.project=${d.project} and a.id in ${tx(requiredAssets)} and a.studio_pending and a.removed_at is null
         and u.verified_at is not null for update of a`
     check(allowed.length===new Set(requiredAssets).size)
    }
    if(op==='studioRecordDetails')return (await tx`select a.adjustment_id,a.timeline_person_id,
      coalesce((select jsonb_agg(jsonb_build_object('person_id',p.person_id)) from (
        select person_id from public.family_record_people where record_id=a.id
        union select unnest(draft_people) from book_studio.record_uploads where asset_id=a.id) p),jsonb_build_array(jsonb_build_object('person_id',${d.subject}::uuid))) family_record_people
      from public.family_record_assets a where a.id=${b.asset}`)[0]
    const event=a.input_event
    const fact=a.input_fact||event?.id
    if(fact){
     check(typeof fact==='string'&&recordUuid.test(fact))
     const [existing]=await tx`select studio_project,person_id from public.family_person_profile_facts where id=${fact} for update`
     if(existing)check(existing.studio_project===d.project&&existing.person_id===d.subject)
     else check(name==='save_family_event'||(name==='save_family_records_with_event'&&event.mode==='new'))
    }
    if(write){
     check(a.input_person===undefined||a.input_person===d.subject)
     if(a.input_people)check(Array.isArray(a.input_people)&&a.input_people.includes(d.subject)&&a.input_people.length<=100)
     if(a.input_records){
      check(Array.isArray(a.input_people)&&a.input_people.includes(d.subject)&&requiredAssets.length>0)
      const tree=new Set([d.subject,...(d.family_setup?.people||[]).map((p:any)=>p.id)])
      const family=await tx`select p.id from public.persons p join public.book_projects bp on bp.family_id=p.family_id
        where bp.id=${d.project} and p.id in ${tx(a.input_people)}`
      const live=new Set(family.map((p:any)=>p.id))
      const pending=[...new Set(a.input_people.filter((id:string)=>!live.has(id)))]
      check(pending.every(id=>tree.has(id)))
      // Pending relatives have no persons row until write_family runs at handoff.
      await tx`update book_studio.record_uploads set draft_people=array(select value::uuid from jsonb_array_elements_text(${tx.json(pending)}))
        where project=${d.project} and asset_id in ${tx(requiredAssets)}`
      if(a.input_birth!==undefined){
       check(name==='save_family_record_shelf_with_scope'&&recordUuid.test(a.input_birth)
         &&a.input_people.includes(a.input_birth))
       const [existing]=await tx`select count(*)::int count from book_studio.record_uploads u
         join public.family_record_assets a on a.id=u.asset_id
         where u.project=${d.project} and u.birth_person_id=${a.input_birth} and a.removed_at is null
           and not (u.asset_id in ${tx(requiredAssets)})`
       if(existing.count+new Set(requiredAssets).size>10)throw Error('写真・動画は1つの出来事につき、合わせて10件まで添付できます。')
       await tx`update book_studio.record_uploads set birth_person_id=${a.input_birth}
         where project=${d.project} and asset_id in ${tx(requiredAssets)}`
      }
      a.input_people=a.input_people.filter((id:string)=>live.has(id))
      a.input_records=a.input_records.map((row:any)=>({...row,sharing:{scope:'private',groupIds:[],individual:true}}))
     }
     if(name==='save_family_event'){a.input_scope='private';a.input_groups=[]}
     if(event?.mode==='new')a.input_event={...event,audience:{scope:'private',groupIds:[]}}
    }
    await identity(tx,s.recipient)
    const result=await studioRecordRpc(tx,name,a)
    await tx`reset role`
    if(write)await audit(name,fact||requiredAssets[0]||d.subject)
    return result
   }
   if(op==='reserveStudioAdjustment'||op==='finishStudioAdjustment'){
    check(s.mode==='studio'&&d.stage==='editing'&&b.person===d.subject&&recordUuid.test(b.asset)&&recordUuid.test(b.adjustment))
    const [record]=await tx`select u.asset_id from book_studio.record_uploads u join public.family_record_assets a on a.id=u.asset_id
      where u.project=${d.project} and u.asset_id=${b.asset} and u.verified_at is not null
        and a.asset_type='photo' and a.studio_pending and a.removed_at is null`
    check(record)
    const path=d.account+'/'+b.asset+'/adjusted-'+b.adjustment
    if(op==='reserveStudioAdjustment'){
     check(typeof b.mime==='string'&&b.mime.startsWith('image/')&&recordMime.test(b.mime)&&Number.isSafeInteger(b.size)&&b.size>0&&b.size<=30_000_000)
     await tx`insert into book_studio.record_adjustments(path,asset_id,actor,mime,expected_size)
       values(${path},${b.asset},${actor},${b.mime},${b.size}) on conflict do nothing`
    }
    const [reservation]=await tx`select * from book_studio.record_adjustments where path=${path} and actor=${actor}`
    check(reservation)
    const [object]=await tx`select id,version,metadata from storage.objects
      where bucket_id=${studioRecordBucket} and name=${path}`
    if(op==='reserveStudioAdjustment'){
     check(reservation.mime===b.mime&&Number(reservation.expected_size)===b.size)
     return {path,uploaded:!!object}
    }
    check(object&&Number(object.metadata?.size)===Number(reservation.expected_size)
      &&object.metadata?.mimetype?.split(';')[0]===reservation.mime)
    check(hasMediaHeader(await readStudioMediaPrefix(path),reservation.mime))
    const [inspection]=await tx`select public.family_storage_confirm_upload_inspection(${object.id},${object.version}) verified`
    check(inspection.verified)
    await tx`update book_studio.record_adjustments set verified_at=now() where path=${path}`
    await audit(op,b.asset)
    return true
   }
   if(['studioRecords','reserveStudioRecord','finishStudioRecord'].includes(op)){
    check(['studio','view'].includes(s.mode)&&recordUuid.test(b.person))
    if(op==='studioRecords'){
     return await tx`select a.id,a.title,a.caption,a.event_year,a.event_month,a.event_day,a.adjustment_id,
       a.asset_type as kind,a.ready,a.created_at,associations.people
       from book_studio.record_uploads u join public.family_record_assets a on a.id=u.asset_id
       cross join lateral (
         select array(select person_id from public.family_record_people where record_id=a.id
           union select unnest(u.draft_people)) people
       ) associations
       where u.project=${d.project} and u.verified_at is not null and a.studio_pending and a.removed_at is null
         and (a.ready or u.deliver_on_release)
         and (${b.person}::uuid=${d.subject} or ${b.person}::uuid=any(associations.people))
       order by a.created_at desc,a.id`
    }
    check(b.person===d.subject&&s.mode==='studio'&&d.stage==='editing'&&typeof b.asset==='string'&&recordUuid.test(b.asset))
    const [book]=await tx`select bp.family_id from public.book_projects bp
      join public.user_person_links link on link.person_id=bp.subject_person_id
        and link.user_id=bp.owner_user_id and link.role='self'
      where bp.id=${d.project} and bp.owner_user_id=${d.account}
        and bp.subject_person_id=${d.subject} and bp.access_status='paid'
        and bp.production_method_v2='interview_staff' and bp.status='active'`
    check(book)
    const path=d.account+'/'+b.asset+'/original'
    const [pending]=await tx`select u.*,a.asset_type,a.title from book_studio.record_uploads u
      join public.family_record_assets a on a.id=u.asset_id
      where u.project=${d.project} and u.asset_id=${b.asset} and a.studio_pending`
    if(op==='reserveStudioRecord'){
     check(typeof b.mime==='string'&&recordMime.test(b.mime)&&Number.isSafeInteger(b.size)&&b.size>0)
     const kind=b.mime.startsWith('image/')?'photo':'video'
     check(b.size<=(kind==='photo'?30_000_000:500_000_000))
     if(pending)check(pending.reserved_by===actor&&pending.mime===b.mime&&Number(pending.expected_size)===b.size)
     else {
      const title=typeof b.title==='string'?b.title.trim().slice(0,100):''
      await tx`insert into public.family_record_assets(id,owner_user_id,family_id,asset_type,title,studio_pending)
        values(${b.asset},${d.account},${book.family_id},${kind},${title},true)`
      await tx`insert into book_studio.record_uploads(asset_id,project,mime,expected_size,reserved_by,deliver_on_release)
        values(${b.asset},${d.project},${b.mime},${b.size},${actor},${b.commonForm!==true})`
      await audit('reserveStudioRecord',b.asset)
     }
     const [existing]=await tx`select 1 from storage.objects where bucket_id=${studioRecordBucket} and name=${path}`
     return {path,uploaded:!!existing}
    }
    check(pending&&pending.reserved_by===actor)
    if(!pending.verified_at){
     const [object]=await tx`select id,version,metadata from storage.objects
       where bucket_id=${studioRecordBucket} and name=${path}`
     check(object&&Number(object.metadata?.size)===Number(pending.expected_size)
       &&object.metadata?.mimetype?.split(';')[0]===pending.mime)
     check(hasMediaHeader(await readStudioMediaPrefix(path),pending.mime))
     const [inspection]=await tx`select public.family_storage_confirm_upload_inspection(${object.id},${object.version}) verified`
     check(inspection.verified)
     await tx`select family_private.commit_family_media_reference(${studioRecordBucket},${path})`
     await tx`update book_studio.record_uploads set verified_at=now() where asset_id=${b.asset}`
     await audit('finishStudioRecord',b.asset)
    }
    return {id:b.asset,title:pending.title,kind:pending.asset_type}
   }
   if(op==='attachment'&&a.kind==='person-record'){
    check(recordUuid.test(a.personId))
    const [record]=await tx`select a.owner_user_id as owner,a.id,a.adjustment_id
     from book_studio.record_uploads u join public.family_record_assets a on a.id=u.asset_id
     where u.project=${d.project} and u.verified_at is not null and a.id=${a.id}
       and a.studio_pending and a.removed_at is null and (a.ready or u.deliver_on_release)
       and (${a.personId}::uuid=${d.subject} or (${a.original!==true} and (
         ${a.personId}::uuid=any(u.draft_people) or exists (
           select 1 from public.family_record_people where record_id=a.id and person_id=${a.personId}::uuid
         )
       )))`
    if(record) return {bucket:studioRecordBucket,path:record.owner+'/'+record.id+'/'+
      (record.adjustment_id&&!a.original?'adjusted-'+record.adjustment_id:'original')}
    check(a.original!==true)
   }
   if(op==='ring'||op==='rpc'&&groups.includes(name)){
    check(s.mode==='studio'&&d.stage==='editing'&&b.revision===d.revision)
    await audit(op==='ring'?'ring':name,d.project,d.family_setup?.setup?.groups)
    await identity(tx,actor)
    const [r]=await tx`select public.studio_family(${d.project},${d.account},null) v`
    const setup={groups:[],rings:[],portraits:{},...r.v.setup}
    const group=setup.groups[Number(a.input_group)-1]
    if(op==='ring'){
     const {id,slot,title,body}=payload
     check(typeof body==='string'&&typeof title==='string'&&typeof id==='string'&&Number.isInteger(slot)&&slot>=1&&slot<=3)
     const index=setup.rings.findIndex((r:any,i:number)=>(r.id||'ring-'+i)===id)
     if(index>=0)setup.rings[index]={...setup.rings[index],id,slot,body}
     else{
      check(/^[a-f0-9-]{36}$/.test(id)&&setup.rings.length<3&&!setup.rings.some((r:any)=>r.slot===slot))
      setup.rings.push({id,slot,title,body})
     }
    }else if(name==='create_family_sharing_group')setup.groups.push({name:a.input_name.trim(),ids:[d.subject]})
    else if(name==='manage_family_sharing_group')group.name=a.input_name.trim()
    else{
     check(typeof a.input_show==='boolean')
     group.ids=group.ids.filter((id:string)=>id!==a.input_person)
     if(a.input_show)group.ids.push(a.input_person)
    }
    check(new Set(setup.groups.map((g:any)=>g.name)).size===setup.groups.length)
    return (await tx`select public.studio_family(${d.project},${d.account},${tx.json({setup,base:r.v.base,revision:d.revision})}) v`)[0].v
   }
   if(op==='media'){
    check(s.mode==='studio'&&d.stage==='editing'&&d.revision===b.revision)
    const doc=d.doc
    const item=doc.stories.find((x:any)=>x.id===b.target)
    check(item&&b.source==='book'&&['audio/mp4','image/jpeg'].includes(b.file.type))
    const key=b.audio?'audio':'photos'
    const list=item[key]??=[]
    const hidden = doc.coverSettings?.paper_layout?.choices?.[item.id]?.hiddenIds
    const active = !b.audio && Array.isArray(hidden) ? list.filter((photo:any)=>!hidden.includes(photo.path)) : list
    check(active.length<(b.audio?5:3)&&list.length<30)
    const path='interview-work/'+d.project+'/'+crypto.randomUUID()+(b.audio?'.m4a':'.jpg')
    await put(b.audio?'audio':'photos',path,b.file)
    list.push({path,...b.meta})
    await audit('attach-'+key,d.project,{story:item.id,path})
    await identity(tx,actor)
    return (await tx`select public.studio_desk(${d.account},'save',${d.project},${d.revision},${tx.json(doc)}) v`)[0].v
   }
   if(op==='portrait'||op==='coverUpload'){
    check(s.mode==='studio'&&d.stage==='editing'&&d.revision===b.revision&&b.file.type==='image/jpeg')
    const face=op==='portrait'
    if(face)check((d.family_setup.people??(await tx`select id from public.persons where family_id=(select family_id from public.book_projects where id=${d.project})`)).some((p:any)=>p.id===b.target))
    else check(b.target===d.project)
    const path=face?d.project+'/'+b.target+'/interview-'+crypto.randomUUID()+'.jpg':'interview-work/'+d.project+'/'+crypto.randomUUID()+'.jpg'
    await put(face?'family-person-portraits':'photos',path,b.file)
    await audit(op,d.project,{path})
    return {path}
   }
   if(['draft','saveDraft','savePerson','saveDesign'].includes(op)){
    check(op==='draft'||s.mode==='studio'&&d.stage==='editing'&&b.revision===d.revision)
    await audit(op,d.project)
    const [book]=op==='draft' ? await tx`select purchased_edition_v2 from public.book_projects where id=${d.project} and owner_user_id=${d.account}` : []
    await identity(tx,actor)
    if(op==='savePerson'){
     const {portrait,profile={},...patch}=payload
     check(Object.keys(profile).every(k=>fields.has(k)&&k!=='display_name'))
     const [r]=await tx`select public.studio_family(${d.project},${d.account},${tx.json({...patch,revision:d.revision})}) v`
     if(Object.keys(profile).length){
      const person=r.v.people.find((p:any)=>p.id===patch.id)
      check(person)
      person.operator_profile={...person.operator_profile,...profile}
      await tx`reset role`
      await tx`update book_studio.drafts set family_setup=jsonb_set(family_setup,'{people}',${tx.json(r.v.people)}::jsonb) where project=${d.project}`
      await identity(tx,actor)
     }
     if(portrait){
      const setup={rings:[],groups:[],...r.v.setup,portraits:{...r.v.setup?.portraits,[patch.id]:portrait}}
      return (await tx`select public.studio_family(${d.project},${d.account},${tx.json({setup,base:r.v.base,revision:r.v.revision})}) v`)[0].v
     }
     return r.v
    }
    if(op==='saveDesign'){
     const doc=d.doc
     if(payload.ids){
      check(Array.isArray(payload.ids)&&payload.ids.length&&new Set(payload.ids).size===payload.ids.length&&payload.ids.every((id:string)=>doc.stories.some((x:any)=>x.id===id)))
      doc.ids=payload.ids
     }else{
      check(payload.book_project_id===d.project&&typeof payload.title==='string')
      if(payload.cover_photo_path!==undefined){
       check(!payload.cover_photo_path||payload.cover_photo_path.startsWith('interview-work/'+d.project+'/')&&/^[a-z0-9/-]+[.]jpg$/.test(payload.cover_photo_path))
       doc.coverPath=payload.cover_photo_path
      }
      const {
       include_web_book_qr, cover_style, cloth_color, print_color,
       premium_hardcover_selected, standard_extra_copy_count, standard_reprints_by_color, premium_copy_count, include_gift_package,
       premium_title, premium_subtitle, premium_footer_text, premium_cover_style,
       premium_cloth_color, premium_print_color, premium_cover_photo_mode,
       premium_cover_photo_path, premium_cover_photo_transform, paper_layout
      }=payload
      if(standard_reprints_by_color!=null){
       const [validated]=await tx`select public.book_standard_reprint_total(${tx.json(standard_reprints_by_color)}) as count`
       check(Number.isInteger(validated?.count)&&validated.count>=0&&validated.count<=30)
      }
      if(premium_cover_photo_path!=null){
       check(typeof premium_cover_photo_path==='string'&&premium_cover_photo_path.startsWith('interview-work/'+d.project+'/')
        && /^interview-work\/[a-f0-9-]{36}\/[a-f0-9-]{36}[.]jpg$/.test(premium_cover_photo_path))
      }
      doc.coverSettings={...doc.coverSettings, ...Object.fromEntries(Object.entries({
       include_web_book_qr, cover_style, cloth_color, print_color,
       premium_hardcover_selected, standard_extra_copy_count, standard_reprints_by_color, premium_copy_count, include_gift_package,
       premium_title, premium_subtitle, premium_footer_text, premium_cover_style,
       premium_cloth_color, premium_print_color, premium_cover_photo_mode,
       premium_cover_photo_path, premium_cover_photo_transform, paper_layout
      }).filter(([,value])=>value!==undefined))}
      Object.assign(doc,{title:payload.title,
       ...(Object.hasOwn(payload,'subtitle')?{subtitle:payload.subtitle}:{}),
       ...(Object.hasOwn(payload,'footer_text')?{footerText:payload.footer_text}:{}),
       color:payload.print_color??doc.color,
       ...(Object.hasOwn(payload,'cover_photo_transform')?{transform:payload.cover_photo_transform}:{}),
       choices:paper_layout?.choices??doc.choices})
     }
     return (await tx`select public.studio_desk(${d.account},'save',${d.project},${d.revision},${tx.json(doc)}) v`)[0].v
    }
    if(op==='saveDraft'){
     const doc=d.doc
     const story=doc.stories.find((x:any)=>x.id===payload.id)
     check(story&&typeof payload.body==='string'&&payload.body.trim())
     story.body=payload.body
     const [r]=await tx`select public.studio_desk(${d.account},'save',${d.project},${d.revision},${tx.json(doc)}) v`
     return r.v
    }
    const [r]=await tx`select public.studio_family(${d.project},${d.account},null) v`
    const [p]=await tx`select public.studio_desk(${d.account},'open',${d.project},null,'{}') v`
    return {...r.v,...p.v,purchasedEdition:book?.purchased_edition_v2,locked:d.locked,self:d.subject}
   }
   if(op==='sign'&&b.bucket==='family-person-portraits'&&Object.values(d.family_setup?.setup?.portraits||{}).includes(b.path)&&b.path.startsWith(d.project+'/'))return {bucket:b.bucket,path:b.path}
   if(op==='sign'&&(
     b.bucket==='photos'&&[d.doc.coverPath,d.doc.coverSettings?.premium_cover_photo_path].includes(b.path)
      &&b.path.startsWith('interview-work/'+d.project+'/')||
     d.doc.stories?.some((x:any)=>[...(x.audio||[]),...(x.photos||[])].some(m=>m.path===b.path))
      &&['audio','photos'].includes(b.bucket)&&b.path.startsWith('interview-work/'+s.project+'/')
      || b.bucket==='audio'&&d.locked&&[d.locked,...(d.locked.additional||[])].some((r:any)=>r.path===b.path&&b.path.startsWith(s.recipient+'/'+r.id+'/studio-')))){
      check(!/[\\%?#]/.test(b.path)&&!b.path.split('/').some((x:string)=>!x||x==='.'||x==='..'))
      await audit('draft-media',d.project)
      return {bucket:b.bucket,path:b.path}
   }
   check(!writing)
  }
  await identity(tx,s.recipient)
  if(op==='rpc'&&read.has(name)){
   const result=await permittedRpc(tx,name,a)
   if(name==='family_profile_editor'&&result)delete result.draft
   return result
  }
  if(op==='attachment'){
   let row
   if(a.kind==='person-record') [row]=await tx`select bucket,path from public.resolve_family_record_context(input_person=>${a.personId},input_asset=>${a.id})`
   else if(a.kind==='timeline') [row]=await tx`select bucket,path from public.resolve_family_timeline_attachment(${a.id})`
   else if(['ring-record-free','ring-record-book'].includes(a.kind)) [row]=await tx`select bucket,path from public.resolve_family_ring_record(input_kind=>${a.kind==='ring-record-book'?'book':'free'},input_media=>${a.id})`
   else [row]=await tx`select bucket,path from public.resolve_family_story_attachment(${a.id})`
   check(row?.path&&!/[\\%?#]/.test(row.path)&&!row.path.split('/').some((x:string)=>!x||x==='.'||x==='..'))
   await tx`reset role`;await audit('attachment',a.id)
   return row
  }
  if(op==='sign'){
   check(['audio','photos','family-ring-media','family-person-portraits','family-records','family-free-story-media'].includes(b.bucket))
   check(typeof b.path==='string'&&!b.path.split('/').some((x:string)=>!x||x==='..'||x==='.')&&!/[\\%?#]/.test(b.path))
   const rows=await tx`select id from storage.objects where bucket_id=${b.bucket} and name=${b.path}`
   check(rows.length===1)
   await tx`reset role`; await audit('read-media',rows[0].id)
   return {bucket:b.bucket,path:b.path}
  }
  if(op==='select'){
   check(tables.has(name)&&filters.length<=12)
   let where=tx`true`
   for(const [k,v,kind] of filters){
    if(k==='user_questions.answered_at'&&kind==='not')continue
    check(/^[a-z_]+$/.test(k))
    if(kind==='in'){if(!v.length)return [];where=tx`${where} and ${tx(k)} in ${tx(v)}`}
    else if(kind==='is'&&v===null)where=tx`${where} and ${tx(k)} is null`
    else {check(kind==='eq');where=tx`${where} and ${tx(k)}=${v}`}
   }
   return await tx`select * from public.${tx(name)} where ${where} limit 3000`
  }
  check(writing&&s.mode==='support')
  let before,resource,result
  if(op==='legacyVoice'){
   check(b.audio&&typeof b.body==='string'&&b.body.trim()&&Array.isArray(b.segments)&&b.segments.length===b.files.length&&b.segments.every((x:any)=>typeof x==='string'&&x.trim()))
   const [q]=await tx`select uq.sequence_order,uq.status from public.book_projects p
    join public.user_questions uq on uq.book_project_id=p.id
    join public.user_person_links l on l.user_id=p.owner_user_id and l.person_id=p.subject_person_id and l.role='self'
    where p.id=${b.p} and uq.id=${b.q} and uq.is_active and uq.user_id=${s.recipient} and p.owner_user_id=${s.recipient}
      and p.status='active' and p.project_type='koebook' and p.access_status in ('paid','legacy','gifted','zero_paid')
      and not public.family_managed(p.id) and (public.get_book_work(p.id)->>'confirmed_at') is null for update of uq`
   check(q)
   const [existing]=await tx`select id,text_revision from public.answers where book_project_id=${b.p} and user_question_id=${b.q} and user_id=${s.recipient} for update`
   check(existing?existing.id===b.answer&&existing.text_revision===b.revision&&!b.locked:!b.answer&&q.status!=='answered'&&b.revision===0)
   const aid=existing?.id||crypto.randomUUID(), attempt=crypto.randomUUID()
   const paths=b.files.map((f:File,i:number)=>[s.recipient,b.p,aid,'part-0'+(i+1)+'-'+crypto.randomUUID()+'.'+f.type.split('/')[1]].join('/'))
   await tx`select public.reserve_recording_audio_upload(${b.p},${b.q},${aid})`
   await tx`insert into public.answer_recording_attempts(id,user_id,book_project_id,sequence_order,answer_id,mode,storage_paths)
     values(${attempt},${s.recipient},${b.p},${q.sequence_order},${aid},${existing?'append':'initial'},${paths}::text[])`
   for(let i=0;i<paths.length;i++)await put('audio',paths[i],b.files[i])
   const raw=b.segments.join('\n\n')
   const args={input_attempt_id:attempt,input_base_text_revision:b.revision,input_body:b.body,input_transcript_raw:raw,
    input_transcript_clean:raw,input_transcript_readable:b.body,input_transcript_essay:'',input_selected_style:'readable',
    input_segment_transcripts:b.segments,input_allow_rewrite:false}
   const [saved]=b.locked?await tx`select public.save_owned_answer_with_privacy('recording',${tx.json(args)},true) v`:
    await tx`select public.commit_answer_recording_with_segments(${attempt},${b.revision},${b.body},${raw},${raw},${b.body},'','readable',${b.segments}::text[],false) v`
   check(saved.v?.status==='saved'&&saved.v.answer_id===aid)
   result=resource=aid
  }else if(op==='voiceUpload'){
   check(b.audio&&['audio/webm','audio/mp4'].includes(b.file.type))
   const [u]=await tx`select public.family_reserve_upload(${b.p},'audio',${b.file.type.split('/')[1]}) v`
   await put('audio',u.v.path,b.file)
   resource=u.v.id;result=u.v
  }else if(op==='rpc'&&recording.includes(name)){
   resource=a.q||a.question_uuid||a.target||a.p||a.input_user_question_id
   if(name==='save_shared_book_answer_with_lock'){
    result=(await tx`select public.save_shared_book_answer_with_lock(${a.p},${a.q},'{}'::uuid[],${a.operation},${tx.json(a.payload)},${a.locked}) v`)[0].v
   }else if(name==='family_commit_voice'){
    result=(await tx`select public.family_commit_voice(${a.uploads}::uuid[],${a.question_uuid},${tx.json(a.draft)},${a.continuation??null}) v`)[0].v
   }else if(name==='family_revise_voice'){
    result=(await tx`select public.family_revise_voice(${a.p},${a.target},${a.uploads}::uuid[],${a.mode},${tx.json(a.draft)},${a.expected_revision}) v`)[0].v
   }else if(name==='family_theme_navigate'){
    result=(await tx`select public.family_theme_navigate(${a.p},${tx.json(a.expected)},${a.action}) v`)[0].v
   }else result=await permittedRpc(tx,name,a)
  }else if(op==='rpc'&&(groups.includes(name)||name==='add_custom_story_question')){
   result=await permittedRpc(tx,name,a)
   resource=a.input_group||a.input_family||a.input_book_project_id
  }else if(op==='newStory'){
   check(payload.created_by===s.recipient&&payload.visibility==='private')
   const [row]=await tx`select 1 from public.user_person_links where user_id=${s.recipient} and person_id=${payload.person_id}`
   check(row)
   await tx`insert into public.family_free_stories(family_id,person_id,question_slot,question_key,question_text,visibility,created_by)
   values(${payload.family_id},${payload.person_id},${payload.question_slot},${payload.question_key},${payload.question_text},${payload.visibility},${s.recipient})`
   resource=payload.person_id;result=true
  }else if(op==='media'){
   if(b.voice)check(b.audio&&typeof b.voice.body==='string'&&b.voice.body.trim().length>0)
   const free=b.source==='free'
   check(free||b.source==='book')
   const bucket=b.audio?'audio':'photos'
   const ext=b.audio?({'audio/mp4':'mp4','audio/webm':'webm','audio/mpeg':'mp3','audio/wav':'wav'} as any)[b.file.type]:'jpg'
   check(ext)
   if(free){
    const [story]=await tx`select * from public.family_free_stories where id=${b.target} and created_by=${s.recipient} for update`
    check(story)
    const path=s.recipient+'/'+story.id+'/'+crypto.randomUUID()+'.'+ext
    await put(bucket,path,b.file)
    await tx`insert into public.family_free_story_media(story_id,asset_type,storage_bucket,storage_path,uploaded_by,duration_seconds)
      values(${story.id},${b.audio?'audio':'photo'},${bucket},${path},${s.recipient},${b.meta.seconds??null})`
    resource=story.id
    result={path}
    if(b.voice){
     check(story.revision===b.voice.revision)
     before=story
     ;[result.story]=await tx`update public.family_free_stories set body=${b.voice.body},revision=revision+1,updated_at=now() where id=${story.id} returning body,revision`
     check(result.story)
    }
   }else{
    const [answer]=await tx`select a.id,a.book_project_id pid,p.family_id,a.subject_person_id from public.answers a join public.book_projects p on a.book_project_id=p.id
     where a.id=${b.target} and a.user_id=${s.recipient} and p.owner_user_id=${s.recipient} and p.status='active' and p.access_status in ('paid','gifted','legacy','zero_paid')
     and (public.get_book_work(p.id)->>'confirmed_at') is null for update of a`
    check(answer)
    const kind=b.audio?'audio':'photo'
    const [{n}]=await tx`select count(*)::int n from public.media_assets m where answer_id=${answer.id} and asset_type=${kind}
     and (${b.audio} or not coalesce((select (c.paper_layout->'choices'->m.answer_id::text->'hiddenIds') ? m.id::text
         from public.book_cover_settings c where c.book_project_id=m.book_project_id),false))`
    check(n<(b.audio?5:3))
    const path=s.recipient+'/'+answer.pid+'/'+answer.id+'/'+kind+'-'+crypto.randomUUID()+'.'+ext
    await put(bucket,path,b.file)
    await tx`insert into public.media_assets(answer_id,user_id,book_project_id,family_id,person_id,asset_type,storage_path,meta_json)
     values(${answer.id},${s.recipient},${answer.pid},${answer.family_id},${answer.subject_person_id},${kind},${path},${tx.json({...b.meta,content_type:b.file.type})})`
    resource=answer.id
    result={path}
    if(b.voice){
     result.story=(await tx`select public.family_ring_update_book_story(${resource},${b.voice.revision},${b.voice.body},${b.voice.locked}) v`)[0].v
     check(result.story)
    }
   }
  }else if(op==='portrait'||op==='coverUpload'){
   const face=op==='portrait'
   check(b.file.type==='image/jpeg')
   if(face){
    const [p]=await tx`select public.family_profile_editor(${b.target}) v`
    check(p.v?.person?.id===b.target||p.v?.manage)
   }else{
    const [p]=await tx`select id from public.book_projects where id=${b.target} and owner_user_id=${s.recipient} and status='active'`
    check(p)
   }
   const path=(face?s.recipient+'/'+b.target+'/':'book-covers/'+b.target+'/cover-')+crypto.randomUUID()+'.jpg'
   await put(face?'family-person-portraits':'photos',path,b.file)
   resource=b.target;result={path}
  }else if(op==='cover'){
   resource=payload.book_project_id
   check(resource&&typeof payload.title==='string'&&b.expected!==undefined)
   const [w]=await tx`select public.get_book_work(${resource}) v`
   check(w?.v&&!w.v.confirmed_at)
   ;[before]=await tx`select * from public.book_cover_settings where book_project_id=${resource} for update`
   check(before?Date.parse(before.updated_at)===Date.parse(b.expected):b.expected===null)
   if(payload.cover_photo_path&&payload.cover_photo_path!==before?.cover_photo_path)check(payload.cover_photo_path.startsWith('book-covers/'+resource+'/')&&/^[a-z0-9/-]+[.]jpg$/.test(payload.cover_photo_path))
   const allowed=['cover_photo_path','title','subtitle','footer_text','cover_style','cloth_color','print_color','include_web_book_qr','cover_photo_transform','paper_layout']
   const values:any={updated_at:new Date()}
   for(const k of allowed)if(Object.hasOwn(payload,k))values[k]=payload[k]
   result=before?await tx`update public.book_cover_settings set ${tx(values)} where book_project_id=${resource} returning *`:await tx`insert into public.book_cover_settings ${tx({...values,book_project_id:resource})} returning *`
   check(result.length===1)
  }else if(op==='relation'){
   const keys=['family_id','person_a_id','person_b_id','relation_type','spouse_end_reason','parentage_kind','union_kind','union_order_a','union_order_b']
   check(Object.keys(payload).length>0&&Object.keys(payload).every(k=>keys.includes(k)))
   resource=b.relation
   if(resource){
    ;[before]=await tx`select * from public.family_person_relations where id=${resource} for update`
    check(before&&keys.every(k=>before[k]===(b.expected[k]??null))&&(!payload.family_id||payload.family_id===before.family_id))
    result=await tx`update public.family_person_relations set ${tx(payload)} where id=${resource} returning *`
   }else result=await tx`insert into public.family_person_relations ${tx(payload)} returning *`
   check(result.length===1);resource=result[0].id
  }else if(op==='rpc'&&name.startsWith('create_family_tree_person_')){
   check(a.input_is_self===false)
   result=await permittedRpc(tx,name,a);resource=result
  }else if(op==='profile'){
   resource=b.person
   check(Object.keys(payload).length>0&&Object.keys(payload).every(k=>fields.has(k)||k==='portrait'&&b.portrait))
   ;[before]=await tx`select public.family_profile_editor(${resource}) v`
   check(before.v?.base===b.base&&!before.v?.draft)
   const [r]=await tx`select public.write_family_profile_draft(${resource},${b.base},null,${tx.json(payload)}) v`
   result=(await tx`select public.commit_family_profile_draft(${resource},${r.v},${b.portrait?tx.json(b.portrait):null}) v`)[0].v
  }else if(op==='update'){
   check(name==='family_free_stories')
   resource=filters.find(([k]:any)=>k==='id')?.[1]
   check(resource)
   ;[before]=await tx`select * from public.${tx(name)} where id=${resource} for update`
   check(before)
   {
    check(Object.keys(payload).every(k=>['body','revision','updated_at','transcript_readable','transcript_raw','transcript_essay'].includes(k))&&payload.revision===before.revision+1)
    payload.updated_at=new Date().toISOString()
   }
   result=await tx`update public.${tx(name)} set ${tx(payload)} where id=${resource} returning *`
   check(result.length===1)
  }else{
   check(op==='rpc'&&edits.has(name))
   resource=a.answer_id||a.input_answer_id||a.q||a.input_project_id
   const t=name==='adjust_book_question'?'user_questions':name==='save_book_selection'?'book_work_manifests':'answers'
   if(name==='save_book_selection'){before=(await tx`select public.get_book_work(${resource}) v`)[0].v}
   else { [before]=await tx`select * from public.${tx(t)} where id=${resource} for update` }
   check(before||name==='save_book_selection')
   if(name==='family_edit_story'){
    check(a.expected&&Object.hasOwn(a.expected,'body')&&Object.hasOwn(a.expected,'style'))
    await tx`select public.family_edit_story(${a.p},${a.answer_id},${a.style},${a.body},${tx.json(a.expected)})`; result=true
   }else if(name==='family_ring_update_book_story'){
    result=(await tx`select public.family_ring_update_book_story(${a.input_answer_id},${a.input_expected_revision},${a.input_body},${a.input_private}) v`)[0].v
   }else if(name==='save_book_selection'){
    result=(await tx`select public.save_book_selection(${a.input_project_id},${a.input_answer_ids}::uuid[],${a.input_expected_revision}) v`)[0].v
   }else{
    result=(await tx`select public.adjust_book_question(${a.p},${a.q},${a.wording},${a.expected}) v`)[0].v
   }
  }
  await tx`reset role`;await audit(op==='media'?(b.audio?'attach-audio':'attach-photo'):op==='rpc'?name:op,resource??null,before)
  return result
 })
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers})
 const expected=url==='https://wquxjeqkumossjxehdop.supabase.co'?'operator-workspace':
  url==='https://zpswxefgfabzvxdbtyvq.supabase.co'?'operator-test':null
 if(!expected||!new URL(req.url).pathname.split('/').includes(expected)||req.method!=='POST')return json(null,403)
 const uploaded:{bucket:string,path:string}[]=[]
 try{
  const auth=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{auth:{persistSession:false}})
  const {data:{user}}=await auth.auth.getUser((req.headers.get('Authorization')||'').replace(/^Bearer /,''))
  check(user)
  let b
  if(req.headers.get('content-type')?.startsWith('multipart/form-data')){
   const form=await req.formData()
   const file=form.get('file')
   check(file instanceof File && file.size>0 && file.size<=25_000_000)
   const f=file as File
   const audio=f.type.startsWith('audio/')
   check((audio||f.type==='image/jpeg')&&hasMediaHeader(new Uint8Array(await f.slice(0,32).arrayBuffer()),f.type))
   const opts=JSON.parse(String(form.get('options')))
   check(['legacyVoice','transcribe','voiceUpload','media','portrait','coverUpload'].includes(opts.op)&&(!audio||['legacyVoice','media','transcribe','voiceUpload'].includes(opts.op)))
   const meta=audio?{seconds:opts.seconds}:{width:opts.width,height:opts.height}
   check(Object.values(meta).every(v=>Number.isInteger(v)&&v>0&&v<100000))
   const files=form.getAll('file') as File[]
   if(opts.op==='legacyVoice'){
    check(files.length<=5&&files.reduce((n,x)=>n+x.size,0)<=25000000)
    for(const x of files)check(x instanceof File&&['audio/mp4','audio/webm'].includes(x.type)&&hasMediaHeader(new Uint8Array(await x.slice(0,32).arrayBuffer()),x.type))
   }
   b={...opts,file:f,files,audio,meta}
  }else{
   b=await req.json()
   check(!['legacyVoice','transcribe','voiceUpload','media','portrait','coverUpload'].includes(b.op))
  }
  const data=await request(user!.id,b,async(bucket:string,path:string,file:File)=>{
   const storage=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}})
   const {error}=await storage.storage.from(bucket).upload(path,file,{contentType:file.type,cacheControl:'0',upsert:false})
   if(error)throw error
   uploaded.push({bucket,path})
  })
  uploaded.length=0

  if(b.op==='coverSuggestions'){
   const suggestions=await suggestCoverFromStories(data).catch(()=>[])
   return json({success:true,suggestions})
  }
  if(b.op==='draftBookProof'){
   const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}})
   try{
    return await renderDraftBookProof({supabaseUrl:url,admin,actorId:user!.id,projectId:data.projectId,
     work:data.work,edition:b.edition,studioPhotoRows:data.photoRows})
   }catch(error){
    console.error('operator-workspace draftBookProof',error instanceof Error ? error.name : 'failed')
    return draftPdfError(500,'校正用PDFを作成できませんでした。')
   }
  }
  if(b.op==='included'){
   const storage=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}})
   const contributions=await Promise.all(data.map(async({photo_paths,...item}:any)=>({
    ...item,photos:await Promise.all((photo_paths||[]).map(async(path:string)=>{
      check(!/[\\%?#]/.test(path)&&!path.split('/').some(x=>!x||x==='.'||x==='..'))
      const signed=await storage.storage.from('memory-contributions').createSignedUrl(path,900)
      check(signed.data?.signedUrl);return {url:signed.data.signedUrl}
    }))
   })))
   return json({success:true,contributions})
  }
  if(b.op==='transcribe'){
   const form=new FormData()
   form.append('file',b.file,'voice.'+b.file.type.split('/')[1])
   form.append('language','ja')
   form.append('model','gpt-4o-mini-transcribe')
   const response=await fetch('https://api.openai.com/v1/audio/transcriptions',{method:'POST',body:form,signal:AbortSignal.timeout(50000),headers:{Authorization:'Bearer '+Deno.env.get('OPENAI_API_KEY')}})
   check(response.ok)
   const raw=(await response.json()).text?.trim()
   check(raw);return json(raw)
  }
  if(b.op==='sign'||b.op==='attachment'){
   const storage=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}})
   const r=await storage.storage.from(data.bucket).createSignedUrl(data.path,45)
   check(!r.error);return json(r.data)
  }
  return json(data??null)
 }catch(e){
  for(const item of uploaded)await createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!).storage.from(item.bucket).remove([item.path]).catch(()=>{})
  console.error('operator-workspace',e.code||'blocked');return json({error:'操作権限・保存した版・有効時間を確認してください。'},403)}
})
