import FamilyProfileEditor from '../FamilyProfileEditor.jsx';
import FamilyPersonPage from '../FamilyPersonPage.jsx';
import {readInventory,studioGrowth} from './studioGrowth.js';
import PersonNameFields from '../PersonNameFields.jsx';
import {PartialDateFields} from '../PersonDateFields.jsx';
import StudioStoryReview from './StudioStoryReview.jsx';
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
 const [stories,setStories]=useState(null);
 const [inventory,setInventory]=useState(null);
 const [view,setView]=useState(null),[tab,setTab]=useState('ring');
 const [privateRows,setPrivateRows]=useState(null);
 const [photos,setPhotos]=useState({});
 const [extra,showExtra]=useState(false);
 const [data,setData]=useState(null),[form,setForm]=useState(null),[center,setCenter]=useState(null);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{document.querySelector('.studio-family-scroll')?.scrollTo(0,0)},[view,form?.id,tab,extra]);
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
   if(!stage||stage==='released')return;
   let active=true;
   async function load(){
     const result=await api.rpc('studio_desk',{cmd:'open',account_id:recipient,pid,rev:null,payload:{}});
     if(active)setStories(result.data?.doc?.stories??null);
   }
   load().catch(()=>{if(active)setStories(null)});
   return ()=>{active=false};
 },[api,pid,recipient,stage,data?.revision]);
 useEffect(()=>{
   if(!stage||stage==='released')return;
   let active=true,id,loading=false;
   async function refresh(){
     if(loading||document.hidden)return;
     loading=true;
     try{
       const row=await readInventory(api,recipient,id);
       if(active){id=row.id;setInventory(row)}
     }catch{if(active)setInventory({failed:true})}
     finally{loading=false}
   }
   refresh();
   const timer=setInterval(refresh,60000);
   document.addEventListener('visibilitychange',refresh);
   return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh)};
 },[api,recipient,pid,stage]);
 useEffect(()=>{
   if(!view||view!==data?.self||privateRows!==null)return;
   let active=true;
   api.rpc('studio_story_review',{pid,recipient}).then(({data:rows,error})=>{
     if(active)setPrivateRows(error?false:rows);
   },()=>{if(active)setPrivateRows(false)});
   return ()=>{active=false};
 },[api,view,data?.self,privateRows,pid,recipient]);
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
   const parts=(p?.display_name||'').trim().split(/\s+/);
   setMessage('');setForm({id:id||null,family_name:parts.length>1?parts.shift():'',given_name:parts.join(' '),birth_year:p?.birth_year??'',role:''});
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
 const tree=center&&!form&&!extra&&!view;
 const selected=people.find(p=>p.id===view);
 function visit(id,nextTab='ring'){
   if(!person(id))return;
   setView(id);setTab(nextTab||'ring');
 }
 const ring=view===data?.self ? [
   ...(Array.isArray(privateRows)?privateRows:[]).filter(r=>r.source==='年輪').map(r=>({
     source:'free',id:r.id,question:r.title,theme:'年輪',body:r.body,visibility:'private',
     hasAudio:r.media?.some(m=>m.type==='audio'),media:r.media||[]
   })),
   ...(data?.setup?.rings||[]).map((r,i)=>({source:'free',id:'pending'+i,question:r.title,body:r.body,visibility:'private',theme:'年輪'})),
   ...(stories||[]).map((r,i)=>({source:'book',id:r.id,theme:r.themeLabel,question:r.question,body:r.body,
     sequenceOrder:i+1,hasAudio:r.audio.length>0,photoCount:r.photos.length,files:[...r.audio,...r.photos]}))
 ]:[];
 async function media(story){
   const items=[];
   try{
     for(const [index,item] of (story.files||story.media||[]).entries()){
       const kind=item.type||(item.path.endsWith('.m4a')?'audio':'photo');
       if(story.files){
         const {data:link,error}=await api.storage.from(kind==='audio'?'audio':'photos').createSignedUrl(item.path,900);
         if(error)throw error;
         items.push({kind,id:item.path,url:link.signedUrl});
       }else{
         const {data:blob,error}=await api.functions.invoke('studio-story-media',{body:{recipient,pid,source:'年輪',id:story.id,index,path:item.path}});
         if(error||!blob?.size)throw Error();
         items.push({kind,id:item.path,url:URL.createObjectURL(kind==='audio'&&/\.(mp4|m4a)$/i.test(item.path)?blob.slice(0,blob.size,'audio/mp4'):blob)});
       }
     }
     return items;
   }catch(e){items.forEach(m=>{if(m.url.startsWith('blob:'))URL.revokeObjectURL(m.url)});throw e}
 }
 return <div className="studio-family">
 <header className="studio-family-bar">
 <strong>運営代行　{name}　{data&&(released?'引き渡し済み · 保存すると本人側に反映':'引き渡し前 · 非公開')}</strong>
 {data&&!released&&!center&&!form&&!extra&&<button className="studio-action studio-action--outline" onClick={setup}>写真・年輪・グループ</button>}
 {data&&!tree&&!form&&!extra&&<StudioStoryReview client={api} pid={pid} recipient={recipient}/>}
  <button className={button} disabled={busy} onClick={onClose}>代行を終了</button>
 {message&&<p role="status">{message}</p>}</header>
 <div className={tree?"studio-tree-frame":"studio-family-scroll"}>
 {!data&&!client&&<form style={{maxWidth:440,padding:24,margin:'auto'}} onSubmit={e=>{e.preventDefault();run(Object.fromEntries(new FormData(e.currentTarget)),null)}}>
 <label>担当者メールアドレス<input className={input} type="email" name="email" required/></label>
 <label>パスワード<input className={input} type="password" name="password" required/></label>
 <button className={button} disabled={busy}>家族アプリを開く</button></form>}
 {data&&<FamilyAvatarProvider selfId={data.self} people={people} relations={relations}>
 {extra?<InterviewFamilySetup api={api} recipient={recipient} pid={pid} data={data} busy={busy}
 onSave={setup=>run(null,{base:data.base,revision:data.revision,setup})} onCancel={()=>showExtra(false)}/>:form?.id?<div className="fp-app"><FamilyProfileEditor key={form.id} person={person(form.id)} people={people}
   onBack={()=>setForm(null)} studio={{value:form,revision:data.revision,disabled:busy||data.stage==='ready',
     save:fields=>run(null,{id:form.id,name:[fields.family_name,fields.given_name].filter(Boolean).join(' '),
       year:fields.birth_year??'',base:data.base,revision:data.revision})}}/></div>:form?<form className="fp-app fp-form" onSubmit={e=>{e.preventDefault();
 if(released&&!confirm('引き渡し済みです。本人側に反映しますか？'))return;
 run(null,{id:form.id,role:form.role,name:[form.family_name,form.given_name].filter(Boolean).join(' '),year:form.birth_year,base:data.base,revision:data.revision})}}>
 <h2 className="text-xl font-bold mb-4">{'家族を追加'}</h2>
 {!form.id&&<label>本人から見た続柄<select required className={input} value={form.role} onChange={e=>setForm({...form,role:e.target.value})}>
 <option value="">選択してください</option><option value="parent">親</option><option value="spouse">配偶者</option><option value="child">子</option></select></label>}
 <PersonNameFields parts="basic" value={form} onChange={setForm} people={people}/>
 <PartialDateFields parts="year" prefix="birth" label="生年" value={form} onChange={setForm}/>
 <button type="button" disabled={busy} onClick={()=>setForm(null)}>キャンセル</button>　
 <button className={button} disabled={busy||data.stage==='ready'}>{released?'家族アプリに保存':data.stage==='ready'?'制作を編集に戻してください':'非公開で保存'}</button></form>:
 <div className={tree?'fp-app is-tree':'fp-app'}>
 {selected?<React.Fragment>
 {view===data.self&&privateRows===false&&<p role="alert">鍵付きの語りを読み込めませんでした。</p>}
 <FamilyPersonPage key={view} person={{...selected,family_joined:view===data.self&&inventory?.participants>0}}
   ringStories={ring} onLoadRingMedia={media} timelinePeople={people}
   activeTab={tab} onTabChange={setTab} onBack={()=>setView(null)} backLabel={center?'家系図':'ホーム'}
   onProfile={()=>open(view)} onOpenTree={()=>{setCenter(view);setView(null)}}
   visibleBookProjects={view===data.self&&book?[{id:pid,productionPhase:'producing'}]:[]}
   onResumeBook={book}/>
 </React.Fragment>:center?<FamilyTreeScreen {...display} canEditRelations={false} people={people} relations={relations} selfId={data.self} centerId={center} onCenter={setCenter}
 onOpenPerson={visit} onEditProfile={open} onHome={()=>setCenter(null)}/>:
 <FamilyStart accountName={name} onHome={()=>document.querySelector('.studio-family-scroll')?.scrollTo(0,0)}
 onStories={()=>visit(data.self)} onSettings={released?null:setup} onManageGroups={released?null:setup}
 books={book?[{id:pid,name,personId:data.self}]:[]} onResumeBook={book}
 growth={studioGrowth(data,relations,inventory,stories)}
 groups={(data.setup?.groups||[]).map((g,i)=>({name:g.name,id:i+1,is_initial:i===0,person_ids:g.ids}))} people={people} selfId={data.self} storageKey={'staff-family-'+pid}
 onTree={()=>setCenter(data.self)} onOpenPerson={visit} onAddPerson={()=>open(null)}/>}
 </div>}
 </FamilyAvatarProvider>}</div></div>
}
