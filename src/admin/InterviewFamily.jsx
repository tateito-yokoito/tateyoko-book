import InterviewFamilySetup from './InterviewFamilySetup.jsx';
import React,{useEffect,useState} from 'react';
import {createClient} from '@supabase/supabase-js';
import FamilyHome from '../FamilyHome.jsx';
import FamilyTree from '../FamilyTree.jsx';
import {FamilyAvatarProvider} from '../FamilyAvatar.jsx';
import '../family-place.css';

export default function InterviewFamily({client,pid,recipient,onClose}){
 const [api]=useState(()=>client||createClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_ANON_KEY,
   {auth:{persistSession:false,detectSessionInUrl:false,storageKey:'family-test-staff'}}));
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
 const button='rounded-xl bg-[#225641] text-white px-4 py-2 m-1 disabled:opacity-40';
 const input='block w-full border rounded-lg p-3 mb-4 bg-white text-slate-900';
 const released=data?.stage==='released';
 const person=id=>data.people.find(p=>p.id===id);
 function open(id){
   const p=person(id);
   setMessage('');setForm({id:id||null,name:p?.display_name||'',year:p?.birth_year??'',role:''});
 }
 const relations=[...(data?.relations||[])];
 for(const p of data?.people||[])if(p.new==='yes'){
   const parent=p.role==='parent';
   relations.push({id:p.id,person_a_id:parent?p.id:data.self,person_b_id:parent?data.self:p.id,relation_type:p.role==='spouse'?'spouse':'parent_child'});
 }
 return <div className="book-user-light" style={{position:'fixed',inset:0,overflow:'auto',zIndex:9200,background:'#f7f6ef',color:'#203a30'}}>
 <header style={{position:'sticky',top:0,zIndex:100,background:'#fff',padding:12}}>
 <strong>運営代行　{data&&person(data.self).display_name}</strong>　{data&&(released?'引き渡し済み · 保存すると本人側に反映':'引き渡し前 · 非公開')}
 {center&&<button className={button} onClick={()=>{setCenter(null);setForm(null)}}>家族ホーム</button>}
 <button className={button} disabled={busy} onClick={onClose}>代行を終了</button>
 {message&&<p role="status">{message}</p>}</header>
 {!data&&!client&&<form style={{maxWidth:440,padding:24,margin:'auto'}} onSubmit={e=>{e.preventDefault();run(Object.fromEntries(new FormData(e.currentTarget)),null)}}>
 <label>担当者メールアドレス<input className={input} type="email" name="email" required/></label>
 <label>パスワード<input className={input} type="password" name="password" required/></label>
 <button className={button} disabled={busy}>家族アプリを開く</button></form>}
 {data?.locked && <div className="text-center p-3 bg-white">年輪限定　🔒 {data.locked.title}　{Math.floor(data.locked.seconds/60)}分{data.locked.seconds%60}秒　BOOK非掲載・解禁後も本人のみ</div>}
 {data&&<FamilyAvatarProvider people={data.people} relations={relations}>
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
 {center?<FamilyTree people={data.people} relations={relations} selfId={data.self} centerId={center} onCenter={setCenter}
 onOpenPerson={open} onEditProfile={open} onHome={()=>setCenter(null)}/>:
 <>{!released&&<div className="text-center py-3"><button className={button} onClick={()=>{setMessage('');showExtra(true)}}>写真・年輪・家族グループを編集</button>
 <p>顔写真 {Object.keys(data.setup?.portraits||{}).length}枚　年輪 {data.setup?.rings?.length||0}件　グループ {data.setup?.groups?.length||0}件</p></div>}
 <FamilyHome groups={(data.setup?.groups||[]).map((g,i)=>({name:g.name,id:i+1,is_initial:i===0,person_ids:g.ids}))} people={data.people} selfId={data.self} storageKey={'staff-family-'+pid}
 onTree={()=>setCenter(data.self)} onOpenPerson={open} onAddPerson={()=>open(null)}/></>}
 </div>}
 </FamilyAvatarProvider>}</div>
}
