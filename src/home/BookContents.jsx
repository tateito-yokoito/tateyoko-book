import { questionListTitle } from '../lib/bookCurriculum.js';
import BookStoryDeletionConfirmation from '../BookStoryDeletionConfirmation.jsx';
import { deleteEditableBookStory } from '../lib/deleteBookStory.js';
import React,{useEffect,useState} from 'react';
import {Check,ChevronDown,ChevronRight,Lock,Mic,Camera,Video,BookOpen,Minus} from 'lucide-react';
import {bookChapter} from '../lib/bookChapter.js';
import {finishedText} from '../lib/webBook.js';
import {questionGuidance} from '../QuestionCopy.jsx';
import {useBookHeaderGuard} from '../SupporterContextFrame.jsx';
import './book-contents.css';

const keyOf=q=>q.user_question_id || q.id;
const textOf=q=>q.content || q.text;
const extra=q=>Boolean(q.theme_extra_id || ['custom_story','theme_extra'].includes(q.question_role) || /^(CUSTOM_|BOOK_OPTIONAL_)/.test(q.question_id));
const mediaTypes=[['audio',Mic,'音声'],['photo',Camera,'写真'],['video',Video,'動画']];
const bodyOf=a=>a.text || finishedText(a) || a.snippet || '';

function StoryPhotos({client,photos}) {
  const [resolved,setResolved]=useState(null);
  useEffect(()=>{
    let active=true;
    Promise.allSettled(photos.map(async photo=>{
      if (photo.url) return photo.url;
      const {data,error}=await client.storage.from('photos').createSignedUrl(photo.path,60);
      if (error) throw error;
      return data?.signedUrl;
    })).then(results=>{
      if(active)setResolved({photos,urls:results.map(result=>result.status==='fulfilled' && result.value)});
    });
    return()=>{active=false;};
  },[client,photos]);
  if(!photos.length || resolved?.photos!==photos)return null;
  return <span className="bc-photos">
    {resolved.urls.map((url,index)=>url && <img key={photos[index].path || url} src={url} alt={`語りに添えた写真 ${index+1}`}/>)}
  </span>;
}

export const bookContentsReturnLabels = {questions: "質問一覧に戻る", stories: "収録内容に戻る"};

export default function BookContents({initialTab = "questions",client,projectId,questions,visibleAnswers,mediaByAnswerId,canPrepare,onRefresh,onAnswer,onStory,onBack,onPhoto,onVideo,onMemories,onFinishStoryFlow}) {
  const [tab,setTab]=useState(initialTab),[detail,setDetail]=useState(null);
  const [openQuestions,setOpenQuestions]=useState(() => new Set());
  const [openStories,setOpenStories]=useState(() => new Set());
  const [mayDelete,setMayDelete]=useState(false),[notice,setNotice]=useState('');
  const [confirmDelete,setConfirmDelete]=useState(false);
  const [draft,setDraft]=useState(''),[chapter,setChapter]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [rows,setRows]=useState([]),[work,setWork]=useState(null),[mayPrepare,setMayPrepare]=useState(false),[ready,setReady]=useState(false),[revision,reload]=useState(0);
  useBookHeaderGuard(() => {
    if (busy) return 'busy';
    return (detail?.add && draft.trim()) || (detail?.q && draft!==textOf(detail.q)) ? 'unsaved' : null;
  });
  useEffect(()=>{
    let live=true;
    setReady(false);setError('');
    const load=async()=>{
      const [answers,media,videos,selection,permissions,states,deletion]=await Promise.all([
        client.from('answers').select('id,user_question_id,sequence_order,text_revision,selected_style,transcript_essay,transcript_edited,transcript_readable,transcript_clean,transcript_raw,answer_personal_only,access_override').eq('book_project_id',projectId).order('created_at'),
        client.from('media_assets').select('answer_id,asset_type,storage_path').eq('book_project_id',projectId).order('created_at'),
        client.from('video_stories').select('source_answer_id').eq('book_project_id',projectId),
        client.rpc('get_book_work',{input_project_id:projectId}),
        client.rpc('book_question_preparation_allowed',{p:projectId}),
        client.rpc('book_visible_content_states',{p:projectId}),
        client.rpc('book_story_deletion_allowed',{input_project_id:projectId})]);
      if(answers.error || media.error || videos.error || states.error)throw Error('収録内容を読み込めませんでした。');
      if(selection.error && selection.error.code!=='42501')throw Error('収録設定を読み込めませんでした。');
      const statesById=new Map(states.data.map(s=>[s.answer_id,s]));
      const byId=new Map(answers.data.map(a=>[a.id,a]));
      const list=(visibleAnswers ?? answers.data).map(row=>{
        const a={...byId.get(row.id),...row};
        let questionId=a.user_question_id || keyOf(questions.find(q=>keyOf(q)===a.question_id || q.answer_id===a.id) || {});
        if(!questionId){
          const matches=questions.filter(q=>a.catalog_question_id ? q.question_id===a.catalog_question_id : q.sequence_order===a.sequence_order);
          if(matches.length===1)questionId=keyOf(matches[0]);
        }
        const assets=[
          ...(a.media || []).map(m=>({kind:m.kind,path:m.path})),
          ...[...media.data.filter(m=>m.answer_id===a.id),...(mediaByAnswerId?.[a.id] || [])]
            .map(m=>({kind:m.asset_type,path:m.storage_path,url:m.url})),
        ];
        const kinds=new Set(assets.map(m=>m.kind));
        const photos=[...new Map(assets.filter(m=>m.kind==='photo' && (m.path || m.url))
          .map(m=>[m.path || m.url,m])).values()];
        if(videos.data.some(v=>v.source_answer_id===a.id))kinds.add('video');
        const state=statesById.get(a.id);
        return {...a,questionId,kinds,photos,included:state?.included,locked:state?.locked || a.private || a.answer_personal_only || a.access_override==='private_forever'};
      });
      if(live){setRows(list);setWork(selection.data);setMayPrepare(canPrepare && permissions.data===true);setMayDelete(deletion.data===true);setReady(true);}
    };
    load().catch(e=>{if(live)setError(e.message);});
    return()=>{live=false;};
  },[client,projectId,questions,visibleAnswers,mediaByAnswerId,canPrepare,revision]);
  const groups=new Map();
  for(const q of questions){
    if(q.is_active===false || (q.group || q.onboarding_group)==='trial_experience')continue;
    const name=bookChapter(q).label;
    if(!groups.has(name))groups.set(name,[]);
    groups.get(name).push(q);
  }
  const active=tab==='questions' ? openQuestions : openStories;
  const toggle=name=>{
    const next=new Set(active);
    if(next.has(name))next.delete(name);else next.add(name);
    if(tab==='questions')setOpenQuestions(next);else setOpenStories(next);
  };
  const run=async fn=>{if(busy)return;setBusy(true);setError('');try{await fn();}catch(e){setError(e.message || '保存できませんでした。');}finally{setBusy(false);}};
  const showQuestion=q=>{setDetail({q});setDraft(textOf(q));setError('');};
  const included=a=>work ? work.answer_ids.includes(a.id) : a.included;
  const badge=a=>{const Icon=a.locked?Lock:included(a)?BookOpen:Minus;return <small className="bc-status"><Icon size={13}/>{a.locked?'非公開':included(a)==null?'収録設定未確認':included(a)?'収録':'収録外'}</small>;};
  const saveQuestion=()=>run(async()=>{
    const q=detail.q;
    const result=q ? await client.rpc('adjust_book_question',{p:projectId,q:keyOf(q),wording:draft.trim(),expected:q.book_wording ?? textOf(q)})
      : await client.rpc('add_custom_story_question',{input_book_project_id:projectId,input_question_text:draft.trim(),input_chapter_title:chapter,input_position:'end'});
    if(result.error)throw Error(result.error.code==='40001'?'質問文が更新されています。一覧を開き直してください。':'質問を保存できませんでした。');
    await onRefresh();setOpenQuestions(previous=>new Set([...previous,q?bookChapter(q).label:chapter]));setTab('questions');setDetail(null);reload(v=>v+1);
  });
  const a=rows.find(row=>row.id===detail?.a?.id) || detail?.a,q=detail?.q;
  const guidance=q && !a ? questionGuidance(q) : [];
  const deleteStory=()=>{
    if (busy || !a || !q || !ready || !mayDelete) return;
    if (!confirmDelete) return;
    void run(async()=>{
      await deleteEditableBookStory(client, {
        projectId, answerId:a.id, questionId:keyOf(q), textRevision:a.text_revision,
      });
      setConfirmDelete(false);
      setRows(previous=>previous.filter(row=>row.id!==a.id));
      setDetail(null);
      setNotice('語りを削除しました。');
      reload(v=>v+1);
      try { await onRefresh(); }
      catch { setError('最新の質問一覧を読み込めませんでした。画面を開き直してご確認ください。'); }
    });
  };
  return <main className="book-contents">
    <header><button type="button" disabled={busy} onClick={()=>{if(detail){setConfirmDelete(false);setDetail(null);setError('');}else onBack();}}>← 戻る</button><h1>{detail?.add?'質問を追加':a?'収録内容':q?'質問の確認':'質問と収録内容'}</h1></header>
    {error && <p role="alert">{error} <button onClick={()=>reload(v=>v+1)}>再読み込み</button></p>}
    {notice && !detail && <p role="status">{notice}</p>}
    {detail ? <section className="bc-detail">
      {a ? <><h2>{textOf(q)}</h2>{badge(a)}<p className="bc-body">{bodyOf(a)}</p>
        {a.photos.length>0 && <StoryPhotos client={client} photos={a.photos}/>}
        {onStory && <button className="bc-primary" onClick={()=>onStory(a,q)}>回答画面で語りを編集</button>}
        {work && !work.confirmed_at && !a.locked && <button disabled={busy} onClick={()=>run(async()=>{
          const ids=included(a)?work.answer_ids.filter(id=>id!==a.id):[...work.answer_ids,a.id];
          const r=await client.rpc('save_book_selection',{input_project_id:projectId,input_answer_ids:ids,input_expected_revision:work.revision});if(r.error)throw Error('収録設定を保存できませんでした。再読み込みしてください。');setWork(r.data);
        })}>{included(a)?'BOOKの収録から外す':'BOOKに収録する'}</button>}
        {ready && mayDelete && !confirmDelete && <button className="bc-delete" type="button" disabled={busy} onClick={()=>setConfirmDelete(true)}>この語りを削除</button>}
        {ready && mayDelete && confirmDelete && <BookStoryDeletionConfirmation busy={busy}
          onCancel={()=>{setConfirmDelete(false);setError('');}} onConfirm={deleteStory}/>}</>
      : <>{detail.add && <label>テーマ<select value={chapter} onChange={e=>setChapter(e.target.value)}>{[...groups.keys()].map(n=><option key={n}>{n}</option>)}</select></label>}
        {mayPrepare ? <><label>このBOOKの質問文<textarea rows={4} value={draft} maxLength={1000} onChange={e=>setDraft(e.target.value)}/></label>
          <button disabled={busy || draft.trim().length<(detail.add?4:1) || (q && draft.trim()===textOf(q))} onClick={saveQuestion}>{detail.add?'追加する':'質問文を保存する'}</button></>:<h2>{textOf(q)}</h2>}
        {guidance.length>0 && <aside className="bc-hint" aria-labelledby="book-question-hint">
          <h3 id="book-question-hint">ヒント</h3>
          {guidance.map(line=><p key={line}>{line}</p>)}
        </aside>}
        {q && onAnswer && <button className="bc-primary" disabled={busy || q.available===false || (mayPrepare && draft.trim()!==textOf(q))} onClick={()=>onAnswer(q)}>この質問に答える</button>}</>}
    </section> : <>
      <nav aria-label="一覧の切り替え">{[['questions','質問一覧'],['stories','収録内容']].map(([id,label])=><button key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</nav>
      {tab==='stories' && !ready && !error && <p role="status">読み込み中…</p>}
      {[...groups].map(([name,entries])=>{
        const records=rows.filter(a=>entries.some(q=>keyOf(q)===a.questionId));
        if(tab==='stories' && !records.length)return null;
        return <section className="bc-group" key={name}><button className="bc-theme" aria-expanded={active.has(name)} onClick={()=>toggle(name)}>
          {active.has(name)?<ChevronDown/>:<ChevronRight/>}<strong>{name}</strong><small>{tab==='questions'?entries.length:records.length}件</small></button>
          {active.has(name) && (tab==='questions'?entries.map(q=><button className="bc-row" key={keyOf(q)} onClick={()=>showQuestion(q)}>
            {extra(q) && <small>追加の質問</small>}<span>{questionListTitle(q)}</span>{rows.some(a=>a.questionId===keyOf(q)) && <Check size={16} aria-label="回答済み"/>}</button>)
            :records.map(a=>{const q=entries.find(x=>keyOf(x)===a.questionId);return <button className="bc-story" key={a.id} onClick={()=>setDetail({q,a})}>
              <strong>{questionListTitle(q)}</strong><span className="bc-snippet">{bodyOf(a)}</span>
              {a.photos.length>0 && <StoryPhotos client={client} photos={a.photos}/>}<span className="bc-meta">{badge(a)}{mediaTypes.filter(([kind])=>a.kinds.has(kind)).map(([kind,Icon,label])=><small key={kind}><Icon size={14}/>{label}</small>)}</span></button>;}))}
        </section>;
      })}
      {tab==='stories' && ready && !rows.length && <p>まだ語りがありません。</p>}
      {tab==='stories' && ready && rows.length>0 && onFinishStoryFlow &&
        <div className="bc-other">
          <button type="button" onClick={onFinishStoryFlow}>順番に語る流れを終える</button>
          <p>今ある語りの確認・追記へ切り替えます。未回答の質問はあとから選べます。</p>
        </div>}
      {mayPrepare && groups.size>0 && <button className="bc-add" onClick={()=>{setChapter([...active][0] || groups.keys().next().value);setDraft('');setDetail({add:true});}}>＋ 質問を追加</button>}
      {tab==='stories' && <div className="bc-other">{onAnswer && <button onClick={()=>setTab('questions')}>質問を選んで語りを追加</button>}{onPhoto && <button onClick={onPhoto}>写真から語る</button>}{onVideo && <button onClick={onVideo}>動画で語る</button>}{onMemories && <button onClick={onMemories}>大切な人からの語り</button>}</div>}
    </>}
  </main>;
}
