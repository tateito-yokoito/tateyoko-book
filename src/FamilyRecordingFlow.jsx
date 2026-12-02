import React, {useEffect,useMemo,useRef,useState} from 'react';
import {PhotoCorrectionFlow,Scene1_MyPage,Scene_Recording,Scene3_5_VoiceCheck,Scene6_Completion,Scene_EndToday,canWriteStoryQuestion,derivePhotoStoryTitle} from './App.jsx';
import {BookAnswerPhotoDraft} from './lib/bookAnswerPhotoDraft.js';
import {createPortal} from 'react-dom';
import WrittenAnswerEditor from './WrittenAnswerEditor.jsx';
import {canProduce} from './lib/familyConnection.js';
import {createFamilyVoiceService,familyQuestion} from './lib/familyVoice.js';

// No independent family recorder/review markup. Data belongs to the selected
// Person; authentication continues to identify the real operating Account.
export default function FamilyRecordingFlow({client,api,workspace,userId,question,confirmVoiceStart,canWriteText,renderVoice,canAttachPhoto,onRefresh,savedMedia,continuation=null,photo=null,edit=null,onSaved,onBack,onNext,onSkip,onStories}) {

  const current=familyQuestion(question);
  const available=workspace.questions.filter(q=>q.available && q.group===question.group && (!question.theme_code || q.theme_code===question.theme_code));
  const progress={currentIndex:Math.max(0,available.findIndex(q=>q.id===question.id)),total:available.length};
  const photoData=()=>({...(edit ? {editRecordingMode:edit.mode,existingAudioPaths:edit.audioPaths} : {}),...(photo ? {photoItems:[photo],storyOrigin:'photo',photoStoryTitle:'この一枚のこと',photoStoryTitleSource:'fallback'} : {})});
  const [phase,setPhase]=useState(photo || edit?'recording':'question'),[data,setData]=useState(photoData),[error,setError]=useState('');
  const parts=useRef([]),lock=useRef(false),live=useRef(true),generation=useRef(0);
  const savedAnswer=useRef(null);
  const canWrite = userId && (canWriteText ?? (workspace.role === 'supporter' && canProduce(workspace)))
    && !question.answered && !continuation && canWriteStoryQuestion(current);
  const photoEnabled=Boolean(userId && !question.answered && !continuation && !edit && !photo &&
    (canAttachPhoto ?? (workspace.access?.paid && canProduce(workspace))) && canWriteStoryQuestion(current));
  const adapter=useMemo(()=>photoEnabled ? new BookAnswerPhotoDraft({client,userId,projectId:workspace.project_id,
    questionId:question.id,shared:true}) : null,[client,userId,workspace.project_id,question.id,photoEnabled]);
  const [photos,setPhotos]=useState([]),[photoState,setPhotoState]=useState('loading'),[picker,setPicker]=useState(false);
  useEffect(()=>{
    if(!adapter)return;
    let active=true;
    adapter.list().then(rows=>{if(active){setPhotos(rows);setPhotoState('saved');}})
      .catch(()=>{if(active)setPhotoState('failed');});
    return ()=>{active=false;};
  },[adapter]);
  const changePhoto=async action=>{
    setPhotoState('saving');
    try {await action();setPhotos(await adapter.list());setPhotoState('saved');}
    catch(e){setPhotoState('failed');throw e;}
  };
  const answerRpc=(name,args)=>{
    if(adapter && photoState!=='saved') throw Error('写真の下書きを確認してください。');
    if(!photos.length) return client.rpc(name,args);
    const operation=({save_supported_story_text:'text',family_commit_voice:'family_voice',
      append_supporter_recording:'legacy_voice',photo:'photo'})[name];
    if(!operation)throw Error('写真の保存先を確認してください。');
    return client.rpc('finish_shared_question_photos',{p:workspace.project_id,q:question.id,
      photos:photos.map(row=>row.id),operation,payload:args});
  };
  const service=createFamilyVoiceService(client,api,workspace.project_id,answerRpc);
  const choosePhoto=adapter ? ()=>setPicker(true) : undefined;
  const complete = async answerId => {
    savedAnswer.current = answerId;
    if (!live.current) return;
    let navigated = false;
    try { navigated = await onSaved?.(answerId); } catch { /* Refresh on home. */ }
    if (navigated || !live.current) return;
    if (edit) onStories?.();
    else setPhase('done');
  };
  const releaseParts=()=>{parts.current.forEach(part=>{if(part.audioUrl?.startsWith('blob:'))URL.revokeObjectURL(part.audioUrl);});parts.current=[];};
  useEffect(()=>{live.current=true;return()=>{live.current=false;generation.current++;releaseParts();};},[]);
  useEffect(()=>{
    if (!parts.current.length || phase==='done') return;
    const prevent=e=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',prevent);
    return()=>window.removeEventListener('beforeunload',prevent);
  },[phase]);
  const process=async()=>{
    if(lock.current)return;
    lock.current=true;const operation=++generation.current;
    setError('');setPhase('review');
    setData(prev=>({...prev,transcriptionStatus:'processing',polishStatus:'processing'}));
    try {
      const result=await service.process(parts.current,question.text,edit);
      if(!live.current || generation.current!==operation)return;
      const title=photo ? derivePhotoStoryTitle(result.transcriptReadable || result.transcript) : null;
      setData(prev=>({...prev,...result,editedText:result.transcriptReadable,selectedStyle:'readable',transcriptionStatus:'done',
        ...(photo ? {photoStoryTitle:title,photoStoryTitleSource:title==='この一枚のこと'?'fallback':'generated'} : {})}));
    } catch {
      if(live.current && generation.current===operation)setData(prev=>({...prev,transcriptionStatus:'error',polishStatus:'error'}));
    } finally {lock.current=false;}
  };
  const recorded=async(transcript,duration,audioUrl,audioBlob,details={})=>{
    if(!audioBlob?.size){setError('録音データを取得できませんでした。');setPhase('question');return;}
    parts.current.push({audioBlob,audioUrl,duration});
    setData({...photoData(),audioSegments:[...parts.current],audioUrl,
      duration:parts.current.reduce((sum,part)=>sum+Number(part.duration || 0),0),
      addMoreCount:parts.current.length-1,recordingStopReason:details.stopReason,
      selectedStyle:'readable',transcript:'',editedText:''});
    await process();
  };
  const save=async()=>{
    if(lock.current)return;lock.current=true;setError('');
    try {
      const answerId = savedAnswer.current || await service.save(parts.current,question.id,data,continuation,photo,edit);
      await complete(answerId);
    } catch(e) {if(live.current)setError(e.message);}
    finally {lock.current=false;}
  };
  const next=async()=>{
    if(lock.current)return;
    lock.current=true;setError('');
    try{await onNext?.();}catch{setError('次の問いを読み込めませんでした。もう一度お試しください。');}
    finally{lock.current=false;}
  };
  const skip=async()=>{
    if(lock.current)return;lock.current=true;setError('');
    try{await (onSkip || onNext)?.();}
    catch{if(live.current)setError('次の問いへ進めませんでした。もう一度お試しください。');}
    finally{lock.current=false;}
  };
  // Use only the answers returned for this operator by the workspace RPC.
  const existing = !continuation && question.answered
    ? workspace.answers?.filter(answer => answer.question_id === question.id)
    : null;
  const [resolvedMedia,setResolvedMedia]=useState({photos:[],audio:[]});
  useEffect(()=>{
    if (!api || savedMedia) return;
    let active=true;
    const items=(workspace.answers || []).filter(a=>a.question_id===question.id)
      .flatMap(a=>a.media || []).filter(m=>['audio','photo'].includes(m.kind));
    Promise.all(items.map(async m=>({...m,url:await api.mediaUrl(m.kind,m.path)})))
      .then(rows=>{if(active)setResolvedMedia({photos:rows.filter(m=>m.kind==='photo'),audio:rows.filter(m=>m.kind==='audio')});})
      .catch(()=>{if(active)setError('添付ファイルを読み込めませんでした。');});
    return ()=>{active=false;};
  },[api,savedMedia,workspace.answers,question.id]);
  const savedReview = !continuation && question.answered ? {
    answer: { transcript_edited: (existing || []).map(answer => answer.text).filter(Boolean).join('\n\n') },
    photos: savedMedia?.photos || resolvedMedia.photos, audio: savedMedia?.audio || resolvedMedia.audio,
    unavailable: !existing?.length,
  } : null;
  const retryPhoto=()=>changePhoto(async()=>{
    if(adapter.pending)await adapter.add(adapter.pending.file,photos.length);
  }).catch(()=>{});
  const reviewPhotoProps={photos,onAddPhoto:choosePhoto,canCommitMedia:!adapter || photoState==='saved',
    photoSaveState:photoState,onPhotoRetry:retryPhoto};
  const photoPicker=picker && createPortal(<PhotoCorrectionFlow open lightMode awaitCompletion
    onClose={()=>setPicker(false)} onComplete={file=>changePhoto(()=>adapter.add(file,photos.length))}/>,document.body);
  if (phase==='recording' && renderVoice) return <>{renderVoice({
    onBack:()=>setPhase('question'), onSaved:complete, answerRpc,reviewPhotoProps,
  })}{photoPicker}</>;
  return <div className="family-recording-flow fixed inset-0 text-white overflow-y-auto"><div className="max-w-[600px] mx-auto min-h-[100dvh] p-6 flex flex-col">
    {error && <p role="alert" className="text-rose-200 text-sm py-3">{error}</p>}
    <div className="flex-1 min-h-0">
      {phase==='question' && <Scene1_MyPage question={current} progress={progress} userName={workspace.name} onBack={onBack}
        lightMode onPhoto={choosePhoto} photos={photos} photoSaveState={photoState}
        photoDisabled={photoState!=='saved' || photos.length>=3}
        onPhotoRetry={retryPhoto}
        onPhotoRemove={row=>changePhoto(()=>adapter.remove(row.id)).catch(()=>{})}
        onPhotoFinish={async()=>{
          if(lock.current)return;
          if(sessionStorage.getItem(`tateyoko:family-written-answer:${userId}:${workspace.project_id}:${question.id}`)){
            setPhase('writing');return;
          }
          lock.current=true;
          try{const r=await answerRpc('photo',{});if(r.error)throw r.error;await complete(r.data);}
          catch{setError('写真の回答を確定できませんでした。');}finally{lock.current=false;}
        }}
        savedAnswer={savedReview} onSavedAnswerNext={next}
        onNext={()=>{if (!confirmVoiceStart || confirmVoiceStart()) setPhase('recording');}} onWrite={canWrite ? () => setPhase('writing') : undefined} onSkip={onSkip ? skip : undefined} onEndToday={()=>setPhase('end')}/>}
      {phase==='writing' && canWrite && <WrittenAnswerEditor lightMode client={client} userId={userId}
        projectId={workspace.project_id} question={current} progressLabel={`${progress.currentIndex+1} / ${progress.total}`}
        photos={photos} photoSaveState={photoState} onPhoto={choosePhoto} onPhotoRetry={retryPhoto}
        sharedPersistence={{save:text=>answerRpc('save_supported_story_text',{input_book_project_id:workspace.project_id,
          input_user_question_id:question.id,input_text:text}),refresh:async()=>{await onRefresh?.();setPhase('question');}}}
        onClose={()=>setPhase('question')} onSaved={complete}/>}
      {phase==='recording' && <Scene_Recording question={current} progress={progress} userName={workspace.name} autoStart pairedQuestion onBack={()=>setPhase('question')} onComplete={recorded}/>}
      {phase==='review' && <Scene3_5_VoiceCheck light {...reviewPhotoProps} data={data}
        onRetry={()=>{if(lock.current)return;releaseParts();setData(photoData());setPhase('recording');}}
        onAddMore={()=>{if(!lock.current && parts.current.length<5)setPhase('recording');}}
        onRetryTranscription={process}
        onSelectStyle={style=>setData(prev=>({...prev,selectedStyle:style,editedText:({clean:prev.transcriptClean,readable:prev.transcriptReadable,essay:prev.transcriptEssay})[style] || prev.transcript}))}
        onUpdateText={(style,text)=>setData(prev=>({...prev,selectedStyle:style,editedText:text,
          [({clean:'transcriptClean',readable:'transcriptReadable',essay:'transcriptEssay'})[style]]:text}))}
        onProceed={save}/>}
      {phase==='done' && <button onClick={()=>setPhase('question')}>← 戻る</button>}
      {phase==='done' && <Scene6_Completion onTalkMore={next} onHome={onBack} onEndToday={()=>setPhase('end')}/>}
      {phase==='end' && <Scene_EndToday hasSavedAnswer={Boolean(savedAnswer.current)} onResume={()=>setPhase('question')} onOpenStoryPages={onStories || onBack}/>}
    </div>
    {photoPicker}
  </div></div>;
}
