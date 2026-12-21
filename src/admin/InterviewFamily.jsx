import './interview-actions.css';
import InterviewFamilySetup from './InterviewFamilySetup.jsx';
import React,{useEffect,useMemo,useState} from 'react';
import {createClient} from '@supabase/supabase-js';
import {FamilyStart, FamilyTreeScreen, useTreeDisplay} from '../FamilyScreens.jsx';
import {FamilyAvatarProvider} from '../FamilyAvatar.jsx';
import '../family-place.css';

export default function InterviewFamily({client,pid,recipient,onClose,onOpenBook}){
 const [api]=useState(()=>client||createClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_ANON_KEY,
   {auth:{persistSession:false,detectSessionInUrl:false,storageKey:'family-test-staff'}}));
 const display=useTreeDisplay('staff-tree-display');
 const [count,setCount]=useState(null);
 const [photos,setPhotos]=useState({});
 const [extra,showExtra]=useState(false);
 const [data,setData]=useState(null),[form,setForm]=useState(null),[center,setCenter]=useState(null);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const run=async(login,edit)=>{
   if(busy)return;
   setBusy(true);setMessage('');
   try{
     if(login){
       const {error}=await api.auth.signInWithPassword(login);
       if(error) throw Error('運営用ログイン情報をご確認ください');
     }
     const result=await api.rpc('studio_family',{pid,recipient,edit});
     if(result.error)throw Error(result.error.code==='P0001'?result.error.message:'案件の担当権限とログインを確認してください');
     setData(result.data);setForm(null);showExtra(false);
     if(edit)setMessage(result.data.stage==='released'?'家族アプリに保存しました':'非公開で保存しました');
   }catch(e){setMessage(e.message)}finally{setBusy(false)}
 };
 useEffect(()=>{if(client)run(null,null)},[]);
 useEffect(()=>{
   const old=document.body.style.overflow;
   document.body.style.overflow='hidden';
   return ()=>{document.body.style.overflow=old};
 },[]);
 const stage=data?.stage;
 useEffect(()=>{
   if(!stage||!onOpenBook||stage==='released')return;
   let active=true;
   async function load(){
     const result=await api.rpc('studio_desk',{cmd:'open',account_id:recipient,pid,rev:null,payload:{}});
     if(active)setCount(result.data?.doc?.stories?.length??null);
   }
   load().catch(()=>{if(active)setCount(null)});
   return ()=>{active=false};
 },[api,pid,recipient,stage,!!onOpenBook]);
 const portraits=data?.setup?.portraits;
 useEffect(()=>{
   let active=true;
   const urls={};
   setPhotos({});
   for(const [id,path] of Object.entries(portraits||{})){
     if(typeof path!=='string'||!path.startsWith(pid+'/'+id+'/interview-'))continue;
     api.storage.from('family-person-portraits').download(path).then(({data:blob,error})=>{
       if(!active||error||!blob)return;
       urls[id]=URL.createObjectURL(blob);
       setPhotos({...urls});
     });
   }
   return ()=>{active=false;Object.values(urls).forEach(url=>URL.revokeObjectURL(url))};
 },[api,pid,portraits]);
 const people=useMemo(()=>data?.people.map(p=>photos[p.id]?{...p,portrait_url:photos[p.id]}:p)||[],[data,photos]);
 const button='studio-action m-1';
 const input='block w-full border rounded-lg p-3 mb-4 bg-white text-slate-900';
 const released=data?.stage==='released';
 const person=id=>data.people.find(p=>p.id===id);
 function open(id){
   const p=person(id);
   setMessage('');setForm({id:id||null,name:p?.display_name||'',year:p?.birth_year??'',role:''});
 }
 const relations=useMemo(()=>{
 const relations=[...(data?.relations||[])];
 for(const p of data?.people||[])if(p.new==='yes'){
   const parent=p.role==='parent';
   relations.push({id:p.id,person_a_id:parent?p.id:data.self,person_b_id:parent?data.self:p.id,relation_type:p.role==='spouse'?'spouse':'parent_child'});
 }
 return relations;
 },[data]);
 const name=data&&person(data.self)?.display_name;
 const setup=()=>{setMessage('');showExtra(true)};
 const book=onOpenBook&&!released?onOpenBook:null;
 const tree=center&&!form&&!extra;
 return <div className="studio-family">
 <header className="studio-family-bar">
 <strong>運営代行　{name}　{data&&(released?'引き渡し済み · 保存すると本人側に反映':'引き渡し前 · 非公開')}</strong>
 {data&&!released&&!center&&!form&&!extra&&<button className="studio-action studio-action--outline" onClick={setup}>写真・年輪・グループ</button>}
  <button className={button} disabled={busy} onClick={onClose}>代行を終了</button>
 {message&&<p role="status">{message}</p>}</header>
 <div className={tree?"studio-tree-frame":"studio-family-scroll"}>
 {!data&&!client&&<form style={{maxWidth:440,padding:24,margin:'auto'}} onSubmit={e=>{e.preventDefault();run(Object.fromEntries(new FormData(e.currentTarget)),null)}}>
 <label>担当者メールアドレス<input className={input} type="email" name="email" required/></label>
 <label>パスワード<input className={input} type="password" name="password" required/></label>
 <button className={button} disabled={busy}>家族アプリを開く</button></form>}
 {extra&&data?.locked && <div className="text-center p-3 bg-white">年輪限定　🔒 {data.locked.title}　{Math.floor(data.locked.seconds/60)}分{data.locked.seconds%60}秒　BOOK非掲載・解禁後も本人のみ</div>}
 {data&&<FamilyAvatarProvider people={people} relations={relations}>
 {extra?<InterviewFamilySetup api={api} recipient={recipient} pid={pid} data={data} busy={busy}
 onSave={setup=>run(null,{base:data.base,revision:data.revision,setup})} onCancel={()=>showExtra(false)}/>:form?<form style={{maxWidth:480,padding:24,margin:'auto'}} onSubmit={e=>{e.preventDefault();
 if(released&&!confirm('引き渡し済みです。本人側に反映しますか？'))return;
 run(null,{...form,base:data.base,revision:data.revision})}}>
 <h2 className="text-xl font-bold mb-4">{form.id?'人物を編集':'家族を追加'}</h2>
 {!form.id&&<label>本人から見た続柄<select required className={input} value={form.role} onChange={e=>setForm({...form,role:e.target.value})}>
 <option value="">選択してください</option><option value="parent">親</option><option value="spouse">配偶者</option><option value="child">子</option></select></label>}
 <label>表示名<input required maxLength={100} className={input} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
 <label>生年（任意）<input type="number" min="1" max={new Date().getFullYear()} className={input} value={form.year} onChange={e=>setForm({...form,year:e.target.value})}/></label>
 <button type="button" disabled={busy} onClick={()=>setForm(null)}>キャンセル</button>　
 <button className={button} disabled={busy||data.stage==='ready'}>{released?'家族アプリに保存':data.stage==='ready'?'制作を編集に戻してください':'非公開で保存'}</button></form>:
 <div className={center?'fp-app is-tree':'fp-app'}>
 {center?<FamilyTreeScreen {...display} canEditRelations={false} people={people} relations={relations} selfId={data.self} centerId={center} onCenter={setCenter}
 onOpenPerson={open} onEditProfile={open} onHome={()=>setCenter(null)}/>:
 <FamilyStart accountName={name} onHome={()=>document.querySelector('.studio-family-scroll')?.scrollTo(0,0)}
 onStories={book||(()=>open(data.self))} onSettings={released?null:setup} onManageGroups={released?null:setup}
 books={book?[{id:pid,name,personId:data.self}]:[]} onResumeBook={book}
 growth={{status:'ready',news:[],stats:{people:{total:people.length},stories:{total:count}}}}
 groups={(data.setup?.groups||[]).map((g,i)=>({name:g.name,id:i+1,is_initial:i===0,person_ids:g.ids}))} people={people} selfId={data.self} storageKey={'staff-family-'+pid}
 onTree={()=>setCenter(data.self)} onOpenPerson={open} onAddPerson={()=>open(null)}/>}
 </div>}
 </FamilyAvatarProvider>}</div></div>
}
