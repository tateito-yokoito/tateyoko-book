// TEST-only fixture adapter. Role selection never enters an authenticated client.
import React from 'react';
import FamilyProductionEntry from './FamilyProductionEntry.jsx';
import {BOOK_CURRICULUM_VERSION,BOOK_MAIN_THEMES} from './lib/bookCurriculum.js';
import {STORY_THEMES} from './lib/storyThemes.js';
import {LIVE_SKIES} from './home/liveSkies.js';

const roles={subject:'本人',facilitator:'制作管理者',co_manager:'共同管理者',helper:'お手伝い',studio:'制作代行'};
const params=new URLSearchParams(location.search);
const role=Object.hasOwn(roles,params.get('book_home_sample'))?params.get('book_home_sample'):'subject';
const legacy=params.get('edition')==='old';
const studio=role==='studio', subject=role==='subject'||studio, producer=role!=='helper';
const projectId='sample-home',uid='sample-home-'+role;
const user={id:uid},project={id:projectId,status:'active',access_status:'paid',subject_person_id:'sample-person',family_id:'sample-family',owner_user_id:'sample-home-facilitator'};
const theme=(legacy?STORY_THEMES:BOOK_MAIN_THEMES)[0];
const questions=['生まれ育った町はどんなところですか？','幼い頃、よく遊んだ場所はどこですか？'].map((text,i)=>({
  id:'q'+i,question_id:legacy?'legacy'+i:'BOOK_20261214_CHILDHOOD_'+(i?'MEMORIES':'HOME'),
  sequence_order:i+5,theme_code:theme.code,theme_order:1,available:true,answered:i===0||params.get('review')==='1',text,content:text
}));
const answers=[{id:'a0',question_id:'q0',user_question_id:'q0',sequence_order:5,transcript_edited:'小さな川が流れる町でした。夕方になると、よく祖母と歩きました。',text:'小さな川が流れる町でした。夕方になると、よく祖母と歩きました。'}];
const workspace={project_id:projectId,person_id:project.subject_person_id,name:'紡木 美和',role:subject?'subject':'supporter',
  can_invite:role==='facilitator',can_produce:producer,production_mode:subject?'subject':'supporter',
  curriculum_version:legacy?null:BOOK_CURRICULUM_VERSION,questions,answers,
  access:{paid:true,can_create:true,main_started_at:true,production_started_at:true}};
try {
  localStorage.setItem('ty-home-install-v1:'+uid,'done');
  localStorage.setItem('ty-first-story-v1:'+uid+':sample-person','done');
} catch { /* The normal first-visit guide will be shown. */ }
const responses={
  family_managed:true,family_journey:workspace,family_list_workspaces:[workspace],
  list_supported_story_projects:[{book_project_id:projectId,support_role:role}],
  get_daily_sky:{sky:LIVE_SKIES[0]},published_question_copy:{},
  book_customer_confirmation_status:{started_at:'2026-12-01'},get_book_work:{answer_ids:['a0'],revision:1},
  book_record_photos_for_preview:[],book_visible_content_states:[],book_question_preparation_allowed:false,book_story_deletion_allowed:false,
  get_supported_book_purchase_context:{...project,can_finalize_book:role==='facilitator'||role==='co_manager',may_pay_for_book:role==='facilitator'||role==='co_manager'}
};
const ok=data=>({data,error:null});
const blocked=()=>({error:{message:'サンプルでは保存や送信はできません。'},data:null});
const client={
  operator:studio?'studio':undefined,
  auth:{getSession:async()=>ok({session:{user}}),getUser:async()=>ok({user}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>blocked()},
  async rpc(name){return Object.hasOwn(responses,name)?ok(structuredClone(responses[name])):blocked()},
  from(name){
    const rows=name==='book_projects'?[project]:name==='answers'?answers:[];
    const query={select:()=>query,eq:()=>query,in:()=>query,limit:()=>query,order:()=>query,is:()=>query,
      maybeSingle:async()=>ok(rows[0]||null),single:async()=>ok(rows[0]||null),
      then:(resolve,reject)=>Promise.resolve(ok(rows)).then(resolve,reject)};
    return query;
  },
  storage:{from:()=>({list:async()=>ok([]),createSignedUrl:async()=>blocked(),upload:async()=>blocked(),remove:async()=>blocked()})},
  functions:{async invoke(name,{body}={}){
    if(name==='story-request' && ['list_included','list_owner','recipients'].includes(body?.action))
      return ok({success:true,contributions:[],requests:[],recipients:[]});
    if(name==='book-production-status')return ok({job:null});
    return blocked();
  }}
};
export default function BookHomeSample(){

  function change(field,value){
    const next=new URL(location.href);next.searchParams.set(field,value);location.assign(next.href);
  }
  return <div className="app-container--book-light book-user-light">
    <div style={{display:'flex',flexWrap:'wrap',gap:8,justifyContent:'center',alignItems:'center',padding:6,background:'#f1f4eb',color:'#264a3e',fontSize:14}}>
      <strong>TEST</strong>
      <select aria-label="役割" value={role} onChange={e=>change('book_home_sample',e.target.value)}>{Object.entries(roles).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
      <select aria-label="BOOKの版" value={legacy?'old':'new'} onChange={e=>change('edition',e.target.value)}><option value="new">新版BOOK</option><option value="old">旧版BOOK</option></select>
      <small>保存・送信なし</small>
    </div>
    <div onClickCapture={e=>{if(e.target.closest('a')){e.preventDefault();window.alert('サンプルのため外部へは移動しません。')}}}>
      <FamilyProductionEntry client={client} projectId={projectId} returnHref="/app?app=family_place&daily_sample=customer"/>
    </div>
  </div>
}
