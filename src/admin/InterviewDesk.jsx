import {ProofDeskEntry} from "../BookProofReview.jsx";
import { privateLayout, privateMedia, withPrivatePaper } from "./interviewPaper.js";
import {currentBookThemeLabel} from "../lib/bookCurriculum.js";
import OperatorEntry,{sharedOperator} from './OperatorEntry.jsx';
import StudioStoryReview from './StudioStoryReview.jsx';
import './interview-actions.css';
import InterviewFamily from './InterviewFamily.jsx';
import React,{useState,useEffect,useMemo} from 'react';
import {createPortal} from 'react-dom';
import ApprovedHome from '../home/ApprovedHome.jsx';
import BookContents from '../home/BookContents.jsx';
import WrittenAnswerEditor from '../WrittenAnswerEditor.jsx';
import {Scene1_MyPage,Scene_BookBuilder} from '../App.jsx';
import {readInterviewBundle} from './interviewBundle.js';
import StudioBookRecordPicker from './StudioBookRecordPicker.jsx';
import Placement from '../BookPhotoPlacementFlow.jsx';

const labels={new:'未着手',editing:'運営制作中',ready:'準備完了・非公開',released:'引き渡し済み'};
const btn='studio-action m-1';
const field='block w-full border border-slate-300 rounded-xl bg-white text-slate-900 p-3 my-2';
const compact=s=>s.normalize('NFKC').replace(/\s+/g,'').replace(/^【TEST】/,'');
async function jpeg(file){
 const img=await createImageBitmap(file);
 const c=document.createElement('canvas'),scale=Math.min(1,3000/Math.max(img.width,img.height));
 c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);
 const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);img.close();
 const blob=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.93));
 if(!blob)throw Error('写真を変換できません');
 return {blob,width:c.width,height:c.height};
}
export default function InterviewDesk({client,accountId,projectId,onRelease,cash,menuRequest,onMenuBack}){
 const useOperator=sharedOperator&&!cash;
 const [returnTab,setReturnTab]=useState('stories');
 const [page,setPage]=useState('desk');
 const [family,setFamily]=useState(null);
 const [list,setList]=useState([]),[work,setWork]=useState(menuRequest?.work),[busy,setBusy]=useState(''),[error,setError]=useState(''),[preview,setPreview]=useState(false),[urls,setUrls]=useState({});
 const [selected,setSelected]=useState(0),[placing,setPlacing]=useState(false),[dirty,setDirty]=useState(false);
 const doc=work?.doc, stories=doc?.stories||[],story=stories[selected],editing=work?.stage==='editing';
 const editedText=doc?.coverSettings?.paper_layout?.storyEdits?.[story?.id];
 const renderRecordPicker = useOperator && editing && work?.id
  ? props => <StudioBookRecordPicker client={client} account={accountId} project={work.id} {...props}/>
  : null;
 const call=async(cmd,payload={},row=work)=>{
  if(cash){
    if(cmd==='list')return [cash.row];
    return cash.request(cmd,{rev:row.revision,doc:cmd==='save'?payload:undefined});
  }
  const {data,error}=await client.rpc('studio_desk',{cmd,account_id:accountId,pid:row?.id??null,rev:row?.revision??null,payload});
  if(error)throw Error(error.message);
  return data;
 };
 const run=async(fn)=>{
  if(busy)return;
  setError('');setBusy('処理中…');
  try{await fn()}catch(e){setError(e.message||'操作できませんでした')}finally{setBusy('')}
 };
 const refresh=async()=>setList(await call('list',{},null));
 useEffect(()=>{if(!menuRequest)refresh().catch(e=>{if(e.message!=='permission denied')setError(e.message)})},[accountId,cash?.row.stage,menuRequest]);
 const upload=async(kind,blob)=>{
   const path=(cash?'cash-work/':'interview-work/')+work.id+'/'+crypto.randomUUID()+(kind==='audio'?'.m4a':'.jpg');
   const {error}=await client.storage.from(cash?'cash-studio':kind==='audio'?'audio':'photos').upload(path,blob,{cacheControl:'0'});
   if(error)throw Error(error.message);
   return path;
 };
 const loadUrls=async paths=>{
   const pairs=await Promise.all(paths.filter(Boolean).map(async path=>{
     const {data,error}=await client.storage.from(cash?'cash-studio':path.endsWith('.m4a')?'audio':'photos').createSignedUrl(path,900);
     if(error)throw Error('素材を開けません。権限と保存状況を確認してください。');
     return [path,data.signedUrl];
   }));
   const loaded=Object.fromEntries(pairs);
   setUrls(prev=>({...prev,...loaded}));
   return loaded;
 };
 const save=async data=>{setWork(await call('save',data));setDirty(false)};
 const patch=data=>{setWork({...work,doc:{...doc,...data}});setDirty(true)};
 const change=data=>patch({stories:stories.map((s,i)=>i===selected?{...s,...data}:s)});
 const changeText=patch=>{
   if(!editedText)return change(patch);
   const layout=privateLayout(doc);
   setWork({...work,doc:withPrivatePaper(doc,{storyEdits:{...layout.storyEdits,[story.id]:{...editedText,...patch}}})});
   setDirty(true);
 };
 const open=async row=>{
   if(row.stage==='new'&&!confirm(row.name+' のBOOKを非公開で制作します。本人側の編集を停止しますか？'))return;
   setPage(cash||useOperator||row.stage==='new'?'desk':'home');
   setWork(await call(row.stage==='new'?'start':'open',{},row));setSelected(0);setUrls({});setDirty(false);
 };
 const importBook=async file=>{
   if(!file)return;
   const next=await readInterviewBundle(file);
   if(compact(next.displayName)!==compact(work.name))throw Error('原稿の対象者とBOOKの登録名が一致しません。反映先を確認してください');
   const tracks=next.stories.flatMap(s=>s.audio);
   if(!confirm(next.displayName+'　'+next.stories.length+'話・肉声'+tracks.length+'本を非公開で取り込みますか？'))return;
   let n=0;
   for(const a of tracks){setBusy('肉声を保存中 '+(++n)+' / '+tracks.length);a.path=await upload('audio',a.blob);delete a.blob}
   await save(next);
 };
 const builder=useMemo(()=>!stories.length?null:{
    rows:stories.map((s,i)=>({id:s.id,user_question_id:s.id,sequence_order:i+1,question_text:s.question,transcript_edited:s.body})),
    qs:stories.map((s,i)=>({id:s.id,user_question_id:s.id,sequence_order:i+1,content:s.question,chapter:currentBookThemeLabel(s.themeCode,s.themeLabel),theme_code:s.themeCode,theme_label:currentBookThemeLabel(s.themeCode,s.themeLabel),theme_order:s.themeOrder})),
    assets:Object.fromEntries(stories.map(s=>[s.id,privateMedia(s,urls)]))
 },[stories,urls]);
 const studioRows=useMemo(()=>builder?.rows.map((row,i)=>({
   ...row,questionId:row.id,text:stories[i].body,photos:stories[i].photos,
   kinds:new Set([...(stories[i].audio.length?['audio']:[]),...(stories[i].photos.length?['photo']:[])]),
   included:!doc.ids||doc.ids.includes(row.id)
 })),[builder,doc]);
 const showBuilder=()=>run(async()=>{
   if(dirty)throw Error('原稿の変更を保存してから開いてください。');
   const loaded=await loadUrls([doc.coverPath,...stories.flatMap(s=>s.photos.map(f=>f.path))]);
   // Freeze the initial props so saving a revision cannot restart playback or
   // reinitialize the editor while it is open.
   setPreview({...builder,layout:privateLayout(doc),
     assets:Object.fromEntries(stories.map(s=>[s.id,privateMedia(s,loaded)])),
     client:{storage:{from:kind=>client.storage.from(cash?'cash-studio':kind)},
       rpc:async()=>({error:new Error('代行画面の保存をご利用ください')})}});

 });
 const review=id=>run(async()=>{
   const i=stories.findIndex(s=>s.id===id);
   if(i<0)throw Error('語りを読み込めませんでした');
   const s=stories[i];
   await loadUrls([...s.audio,...s.photos].map(f=>f.path));
   setSelected(i);setReturnTab(page);setPage('review');
 });
 const assets=files=>files.map(f=>({id:f.path,url:urls[f.path]}));
 const close=()=>{
   if(dirty&&!confirm('未保存の修正を破棄しますか？'))return;
   if(menuRequest){onMenuBack();return;}
   setWork(null);setError('');setUrls({});run(refresh);cash?.refresh();
 };
 const savePaper=async(layout,additions)=>{
   if(!editing||busy||dirty)throw Error('原稿の保存状態を確認してください。');
   await save(withPrivatePaper(doc,layout,additions));
 };
 const uploadPaperPhoto=async(storyId,file)=>{
   if(!editing||!stories.some(s=>s.id===storyId))throw Error('対象の語りを確認してください。');
   const {blob,width,height}=await jpeg(file);
   const path=await upload('photo',blob);
   const signed=await loadUrls([path]);
   return {id:path,storage_path:path,url:signed[path],asset_type:'photo',meta_json:{width,height},
     addition:{storyId,photo:{path,width,height}}};
 };
 const finish=async v=>{
   let coverPath=v.cover?.path||null;
   if(v.cover?.file)coverPath=await upload('photo',(await jpeg(v.cover.file)).blob);
   const order=v.ids.map(id=>stories.find(s=>s.id===id));
   if(!order.length)throw Error('収録する語りを選んでください');
   await save({...doc,title:v.title,subtitle:v.subtitle,footerText:v.footerText,color:v.color,coverPath,transform:v.cover?.transform,
    stories:[...order,...stories.filter(s=>!v.ids.includes(s.id))],ids:v.ids,choices:v.choices});
   setSelected(0);setPreview(false);
 };
 const canRelease=!cash&&work?.stage==='ready'&&work.canRelease&&import.meta.env.VITE_PUBLIC_TEST_MODE!=='true';
 const release=()=>run(async()=>{
    if(!confirm(work.name+' の本人アカウントにBOOK・顔写真・年輪・家族グループを一緒に反映しますか？ 引き渡し後は代行を終了します。'))return;
    if(prompt('本人に公開されます。解禁するには対象者名を入力してください')!==work.name)return;
    const {error}=await client.rpc('studio_release',{pid:work.id,recipient:accountId,rev:work.revision});
    if(error)throw Error(error.message);
    setWork(null);setUrls({});onRelease?.();
    if(menuRequest)onMenuBack();else await refresh();
 });
 if(menuRequest?.destination==='handoff')return createPortal(
  <div className="fixed inset-0 z-[9100] grid place-items-center overflow-auto bg-black/40 p-4">
   <section role="dialog" aria-modal="true" aria-labelledby="interview-handoff-title" className="w-full max-w-lg space-y-4 rounded-xl bg-white p-6 text-slate-900">
    <h2 id="interview-handoff-title" className="text-xl font-semibold">引き渡し内容の確認</h2>
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2">
     <dt>対象者</dt><dd>{work.name}</dd>
     <dt>BOOK</dt><dd>{doc?.title || doc?.displayName || work.name}</dd>
     <dt>収録</dt><dd>{doc?.ids?.length ?? stories.length}話</dd>
     <dt>現在の公開範囲</dt><dd>運営のみ・本人未公開</dd>
     <dt>引き渡し先</dt><dd>{cash?'本人への引き渡し先は未設定':'本人アカウント'}</dd>
     {!cash&&<><dt>対象</dt><dd>BOOK・顔写真・年輪・家族グループ</dd></>}
    </dl>
    {import.meta.env.VITE_PUBLIC_TEST_MODE==='true'&&<p className="text-sm text-slate-600">TESTでは引き渡し内容の確認まで行えます。</p>}
    {canRelease&&<button type="button" className={btn} disabled={!!busy} onClick={release}>本人への引き渡しを開始する</button>}
    {error&&<p role="alert">{error}</p>}
    <button type="button" className={btn} onClick={close}>案件詳細に戻る</button>
   </section>
  </div>,document.body);
 if(!list.length&&!error&&!work)return null;
 return <section className="rounded-2xl bg-white border p-4 text-sm">
 {!menuRequest&&<b>おまかせプラン　運営専用</b>}
 {list.filter(row=>!projectId||row.id===projectId).map(row=><div key={row.id} className="mt-3">{row.name}　{row.title}　{labels[row.stage]}
 <button className={btn} disabled={!!busy||row.stage==='released'} onClick={()=>run(()=>open(row))}>{cash?'非公開の原稿を開く':useOperator?'原稿の取込・引き渡し':'制作を代行する'}</button>
 {!cash&&(useOperator ? ['editing','ready'].includes(row.stage)&&<OperatorEntry client={client} account={accountId} name={row.name} project={row.id} editing={row.stage==='editing'} onClose={refresh}/> : <button className={btn} disabled={!!busy||row.stage==='new'||row.stage==='released'} onClick={()=>setFamily(row)}>家族アプリを代行する</button>)}
 {row.stage==='released'&&<ProofDeskEntry client={client} pid={row.id}/>}
 {row.stage==='released'&&<StudioStoryReview client={client} pid={row.id} recipient={accountId}/>}</div>)}
 {family&&createPortal(<InterviewFamily client={client} pid={family.id} recipient={accountId}
 onOpenBook={()=>{setFamily(null);run(()=>open(family))}} onClose={()=>{setFamily(null);run(refresh)}}/>,document.body)}
 {!work&&error&&<p role="alert">{error}</p>}
 {work&&createPortal(<div className="fixed inset-0 overflow-auto bg-[#f5f5ef] text-[#213f33] book-user-light" style={{zIndex:9100}}>
 {!preview&&story&&page!=='desk'?<>
 <header className="studio-family-bar">
 <strong>運営代行　{work.name}　引き渡し前・非公開</strong>
 {!cash&&<StudioStoryReview client={client} pid={work.id} recipient={accountId}/>}
 <button className={btn} disabled={!!busy} onClick={()=>setPage('desk')}>原稿を編集</button>
 {!cash&&<button className={btn} disabled={!!busy} onClick={()=>{setFamily(list.find(r=>r.id===work.id));setWork(null);setUrls({})}}>家族アプリへ</button>}
 <button className={btn} disabled={!!busy} onClick={close}>代行を終了</button>
 </header>
 {page==='home'?<ApprovedHome questionSet={builder.qs} productionConfirmation
   onReviewContents={()=>setPage('stories')} onAddFromQuestions={()=>setPage('questions')}
   onOpenBookBuilder={showBuilder} supportedActions={{book:true,stories:true}}/>:
 page==='review'?<Scene1_MyPage key={story.id} lightMode question={{...builder.qs[selected],text:story.question}}
   userName={doc.displayName} sectionLabel={currentBookThemeLabel(story.themeCode,story.themeLabel)} progress={{currentIndex:selected,total:stories.length}}
   savedAnswer={{answer:builder.rows[selected],photos:assets(story.photos),audio:assets(story.audio)}}
   onWrite={editing?()=>setPage('write'):undefined}
   onPhoto={editing?()=>setPlacing(true):undefined}
   onBack={()=>setPage(returnTab)} savedFinishLabel="収録内容に戻る" onSavedAnswerNext={()=>setPage(returnTab)}/>:
 page==='write'?<WrittenAnswerEditor userId={'studio-'+accountId} projectId={work.id} lightMode
   question={{...builder.qs[selected],text:story.question}} answer={{...builder.rows[selected],text_revision:work.revision}}
   photos={assets(story.photos)} client={client} onClose={()=>setPage('review')} onSaved={()=>setPage('review')}
   sharedPersistence={{save:async body=>{
     await save({...doc,stories:stories.map((s,i)=>i===selected?{...s,body}:s)});
     return {data:story.id};
   },polish:async()=>{throw Error('制作代行中は自動編集を利用できません。')}}}/>:
 <BookContents studioRows={studioRows} initialTab={page} questions={builder.qs} client={client}
   onBack={()=>setPage('home')} onStory={a=>review(a.id)} onAnswer={q=>review(q.user_question_id)}/>}
 {page==='review'&&<Placement renderRecordPicker={renderRecordPicker} open={placing} photos={story.photos} initialPhoto={null} busy={!!busy} onClose={()=>setPlacing(false)}
   onSave={({file,layout})=>run(async()=>{
     const {blob,width,height}=await jpeg(file);
     const path=await upload('photo',blob);
     await loadUrls([path]);
     await save({...doc,stories:stories.map((s,i)=>i===selected?{...s,photos:[...s.photos,{path,width,height,layout}]}:s)});
     setPlacing(false);
   })}/>}
 </>:!preview?<main style={{maxWidth:1120,margin:'auto',padding:20,lineHeight:1.8}}>
 <button disabled={!!busy} onClick={close}>‹ 戻る</button>
 <h1 className="text-xl font-bold my-4">{menuRequest?(story?'非公開BOOKの確認':'校正用ZIPの取り込み')+'　'+work.name:work.name+'　'+labels[work.stage]}　<span className="text-sm">本人・家族には非公開</span></h1>
 {!cash&&(menuRequest
  ? <details><summary>BOOKの収録・校正の詳細</summary><StudioStoryReview client={client} pid={work.id} recipient={accountId}/></details>
  : <StudioStoryReview client={client} pid={work.id} recipient={accountId}/>)}
 {!story?<div className="p-6 bg-white rounded-xl"><b>校正用一式を取り込む</b>
 <p>インタビュー制作の「入稿前の確認」で保存した本人校正用ZIPを選びます。本人限定の語りは含めません。</p>
 <input type="file" accept=".zip" disabled={!!busy} onChange={e=>{const f=e.target.files[0];e.target.value='';run(()=>importBook(f))}}/></div>:
 <>
 <div className="studio-summary">
   <span>{stories.length}話　肉声 {stories.flatMap(s=>s.audio).length}本　写真 {stories.flatMap(s=>s.photos).length}枚</span>
   <span role="status">{dirty?'未保存の変更あり':'✓ 保存済み'}</span>
 </div>
 <div className="studio-actions">
   {!useOperator&&<button className={btn} disabled={!!busy||dirty} onClick={()=>setPage('home')}>BOOKホームへ</button>}
   {dirty && <button className="studio-action" disabled={!!busy||!editing} onClick={()=>run(()=>save(doc))}>変更を保存</button>}
   <button className="studio-action" disabled={!!busy||dirty} onClick={showBuilder}>{editing?'BOOKを仕上げる':'非公開BOOKをプレビュー'}</button>
   <button className="studio-action studio-action--outline" disabled={!!busy||dirty} onClick={()=>run(async()=>{if(confirm(editing?'準備完了にしますか？ 本人にはまだ公開されません。':'編集に戻しますか？'))setWork(await call(editing?'ready':'edit'))})}>{editing?'引き渡し準備を完了する':'編集に戻す'}</button>
 </div>
 {!useOperator&&<><div className="grid md:grid-cols-[minmax(240px,1fr)_2fr] gap-4">
 <aside className="rounded-xl bg-white p-4">
 <label>家族アプリの表示名案<input className={field} disabled={!editing||!!busy} value={doc.displayName} onChange={e=>patch({displayName:e.target.value})}/></label>
 {stories.map((s,i)=><button key={s.id} disabled={!!busy} onClick={()=>setSelected(i)} className={'text-left w-full p-2 border-b '+(i===selected?'bg-green-100':'')}>{i+1}. {doc.coverSettings?.paper_layout?.storyEdits?.[s.id]?.question??s.question} {doc.ids&&!doc.ids.includes(s.id)?'（収録外）':''}</button>)}</aside>
 <section className="bg-white p-5 rounded-xl"><p>{currentBookThemeLabel(story.themeCode,story.themeLabel)}</p>
 <input aria-label="タイトル" className={field} disabled={!editing||!!busy} value={editedText?.question??story.question} onChange={e=>changeText({question:e.target.value})}/>
 <button className={btn} disabled={!!busy} onClick={()=>run(()=>loadUrls([...story.audio,...story.photos].map(f=>f.path)))}>肉声・写真を開く</button>
 {story.audio.map(f=>urls[f.path]&&<audio key={f.path} controls preload="none" src={urls[f.path]}/>)}
 <textarea aria-label="本文" className={field} rows={14} disabled={!editing||!!busy} value={editedText?.body??story.body} onChange={e=>changeText({body:e.target.value})}/>
 {story.photos.map((f,i)=><div key={f.path}>{urls[f.path]&&<img alt="" style={{maxHeight:180}} src={urls[f.path]}/>}写真 {i+1}　<button disabled={!editing||!!busy} onClick={()=>change({photos:story.photos.filter(p=>p!==f)})}>外す</button></div>)}
 <button className={btn} disabled={!!busy||!editing||story.photos.length>=3} onClick={()=>setPlacing(true)}>写真を追加</button>
 </section></div>
 <Placement renderRecordPicker={renderRecordPicker} open={placing} photos={story.photos} initialPhoto={null} busy={!!busy} onClose={()=>setPlacing(false)}
 onSave={({file,layout})=>run(async()=>{const {blob,width,height}=await jpeg(file);const path=await upload('photo',blob);change({photos:[...story.photos,{path,width,height,layout}]});setPlacing(false);await loadUrls([path])})}/>
 </>}
 </>}
 {!menuRequest&&canRelease&&<button className={btn} disabled={!!busy} onClick={release}>BOOKと家族アプリを一緒に解禁</button>}
 <p className="mt-6 text-sm">解禁するまで本人には見えません。通知・決済は行いません。</p>
 </main>:<Scene_BookBuilder renderRecordPicker={renderRecordPicker} initialStepIndex={2} operatorDraft={{...doc,layout:preview.layout,savePaper:editing?savePaper:null,uploadPaperPhoto,cover:doc.coverPath?{url:urls[doc.coverPath],path:doc.coverPath,transform:doc.transform}:null,save:editing?v=>run(()=>finish(v)):null}}
 project={{subject_name:doc.displayName}} initialBookStories={preview.rows} questionSet={preview.qs} initialBookMediaByAnswerId={preview.assets}
 mayPay={false} mayFinalize={false} readOnly={!editing} adminPreviewClient={preview.client} onBack={()=>setPreview(false)}/>}
 {(busy||error)&&<div style={{position:'fixed',bottom:18,left:'5%',maxWidth:'90%',zIndex:15000,padding:15,background:'#ffedcb'}} role="status">{busy||error} {!busy&&<button onClick={()=>setError('')}>閉じる</button>}</div>}
 </div>,document.body)}
 </section>
}
