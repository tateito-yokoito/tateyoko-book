import StoryAudioFile from './StoryAudioFile.jsx'
import {attachPersonalAudio} from './lib/familyPlaceData.js'
import {polishBookText} from './lib/polishBookText.js';
import {chapterQuestions} from './lib/bookChapter.js';
import React, {useEffect,useMemo,useRef,useState} from 'react';
import {PhotoCorrectionFlow,Scene1_MyPage,Scene_Recording,Scene3_5_VoiceCheck,Scene6_Completion,Scene_EndToday,canWriteStoryQuestion,derivePhotoStoryTitle} from './App.jsx';
import FamilyRecordPicker from './FamilyRecordPicker.jsx';
import {createFamilyRecordShelfStore} from './lib/familyRecordShelfData.js';
import {STORY_PHOTO_LIMIT, storyPhotoLimitMessage} from './lib/storyPhotoLimit.js';
import {BookAnswerPhotoDraft} from './lib/bookAnswerPhotoDraft.js';
import {createPortal} from 'react-dom';
import WrittenAnswerEditor from './WrittenAnswerEditor.jsx';
import {canProduce} from './lib/familyConnection.js';
import {createFamilyVoiceService,familyQuestion} from './lib/familyVoice.js';
import {AnswerPrivacyControl,SavedAnswerPrivacyControl,useBookAnswerLock} from './AnswerInputUI.jsx';
import {useBookHeaderGuard} from './SupporterContextFrame.jsx';
import {BookQuestionFlow} from './QuestionFlowTopBar.jsx';

const sharedSaveOperations = {
  save_supported_story_text: 'text',
  family_commit_voice: 'family_voice',
  family_commit_photo_voice: 'photo_voice',
  append_supporter_recording: 'legacy_voice',
  photo: 'photo',
};

// No independent family recorder/review markup. Data belongs to the selected
// Person; authentication continues to identify the real operating Account.
export default function FamilyRecordingFlow({client,api,workspace,userId,question,confirmVoiceStart,canWriteText,renderVoice,canEditSavedText,canAttachPhoto,onRefresh,savedMedia,reviewAnswerId=null,continuation=null,photo=null,edit:initialEdit=null,onSaved,onBack,onNext,questionNavigation,onStories,savedFinishLabel,voiceSaveLabel,recordFamilyId}) {

  const [edit,setEdit]=useState(initialEdit);
  const [writingBase,setWritingBase]=useState(null);
  const [writtenReview,setWrittenReview]=useState(false);
  const isNewAnswer = !question.answered && !continuation && !edit;
  const privacy = useBookAnswerLock(client, userId && isNewAnswer ? workspace.project_id : null);
  const [privateQuestion,setPrivateQuestion]=useState(null);
  const initialLock = privacy.value === null ? null : privateQuestion === question.id;
  const draftPrivacyControl = initialLock !== null &&
    <AnswerPrivacyControl locked={initialLock} onChange={locked=>setPrivateQuestion(locked ? question.id : null)}/>;
  const current=familyQuestion(question);
  current.sequence_order ||= workspace.questions.findIndex(q=>q.id===question.id)+1;
  const available=chapterQuestions(workspace.questions,question);
  const progress={currentIndex:Math.max(0,available.findIndex(q=>q.id===question.id)),total:available.length};
  const photoData=()=>({...(edit ? {editRecordingMode:edit.mode,editBaseText:edit.baseText,existingAudioPaths:edit.audioPaths} : {}),...(photo ? {photoItems:[photo],storyOrigin:'photo',photoStoryTitle:'この一枚のこと',photoStoryTitleSource:'fallback'} : {})});
  const [phase,setPhase]=useState(photo || edit?'recording':'question'),[data,setData]=useState(photoData),[error,setError]=useState('');
  const parts=useRef([]),lock=useRef(false),live=useRef(true),generation=useRef(0);
  const savedAnswer=useRef(null);
  const inlineBackRef=useRef(null), recordingBackRef=useRef(null);
  const canWrite = userId && (!client.operator || client.assisted || question.answered) && (canWriteText ?? (canProduce(workspace)))
    && (!question.answered || ((canEditSavedText || (api && canProduce(workspace))) && workspace.answers?.some(a=>a.question_id===question.id))) && !continuation && canWriteStoryQuestion(current);
  const photoEnabled=Boolean(userId && !continuation && !edit && !photo &&
    (canAttachPhoto ?? (workspace.access?.paid && canProduce(workspace))) && canWriteStoryQuestion(current));
  const adapter=useMemo(()=>photoEnabled ? new BookAnswerPhotoDraft({client,userId,projectId:workspace.project_id,
    questionId:question.id}) : null,[client,userId,workspace.project_id,question.id,photoEnabled]);
  const [photos,setPhotos]=useState([]),[photoState,setPhotoState]=useState('loading'),[picker,setPicker]=useState(false);
  const [recordPicker, setRecordPicker] = useState(false);
  const [recordFiles, setRecordFiles] = useState(null);
  const [selectionLimit, setSelectionLimit] = useState(STORY_PHOTO_LIMIT);
  const nextPhotoPosition = useRef(0);
  const recordStore = useMemo(() => {
    if (!recordFamilyId || !workspace.person_id || !userId || workspace.role !== 'subject') return null;
    if (client.operator && !client.studioRecords) return null;
    return createFamilyRecordShelfStore(client, userId, recordFamilyId, workspace.person_id,
      Boolean(client.studioRecords), client.studioRecords);
  }, [client, userId, recordFamilyId, workspace.person_id, workspace.role]);
  useBookHeaderGuard(() => {
    if (lock.current || photoState==='saving') return 'busy';
    if (parts.current.length || photos.length || photo) return 'unsaved';
    return null;
  });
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
    const operation=sharedSaveOperations[name];
    if (initialLock !== null && operation) {
      return client.rpc('save_shared_book_answer_with_lock',{p:workspace.project_id,q:question.id,
        photos:photos.map(row=>row.id),operation,
        payload:initialLock ? {...args, explicit_answer_lock:true} : args,locked:initialLock});
    }
    if(!photos.length) return client.rpc(name,args);
    if(!operation)throw Error('写真の保存先を確認してください。');
    return client.rpc('finish_shared_question_photos',{p:workspace.project_id,q:question.id,
      photos:photos.map(row=>row.id),operation,payload:args});
  };
  const service=createFamilyVoiceService(client,api,workspace.project_id,answerRpc,
    workspace.legacyOwner && client.assisted ? {locked:initialLock,pending:isNewAnswer && (privacy.error || privacy.value===null),photos:photos.length} : null);
  const complete = async (answerId, {advance=false,written=false} = {}) => {
    savedAnswer.current = answerId;
    if (!live.current) return;
    const navigated = await onSaved?.(answerId,{advance});
    if (navigated || !live.current) return;
    releaseParts();setData(photoData());setPhotos([]);savedAnswer.current=null;
    setEdit(initialEdit);
    setWrittenReview(written);
    if (initialEdit) onStories?.();
    else setPhase('question');
  };
  const completeVoice = answerId => complete(answerId,{advance:Boolean(voiceSaveLabel)});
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
      setData(prev=>({...prev,...result,editedText:result.transcript,selectedStyle:'readable',transcriptionStatus:'done',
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
      await completeVoice(answerId);
    } catch(e) {
      if(live.current)setError(savedAnswer.current
        ? '語りは保存済みです。画面を移動できなかったため、もう一度お試しください。'
        : e.message);
    }
    finally {lock.current=false;}
  };
  const next=async()=>{
    if(lock.current)return;
    lock.current=true;setError('');
    try{await onNext?.();}catch{setError('次の問いを読み込めませんでした。もう一度お試しください。');}
    finally{lock.current=false;}
  };
  const moveQuestion = destination => {
    if (lock.current || photoState === 'saving') return;
    if (parts.current.length && !window.confirm('未保存の録音があります。問いを移動しますか？')) return;
    destination();
  };
  const rootQuestion = phase === 'question' && !continuation && !edit && !photo;
  const navigation = rootQuestion && questionNavigation ? {
    disabled: questionNavigation.disabled || photoState === 'saving',
    onPrevious: questionNavigation.onPrevious && (()=>moveQuestion(questionNavigation.onPrevious)),
    onNext: questionNavigation.onNext && (()=>moveQuestion(questionNavigation.onNext)),
  } : null;
  const closeRecording = () => setPhase('question');
  const backFromQuestion = phase === 'writing' ? ()=>inlineBackRef.current?.()
    : phase === 'recording' ? ()=>{
      if (recordingBackRef.current) recordingBackRef.current(closeRecording);
      else closeRecording();
    } : onBack;
  // Use only the answers returned for this operator by the workspace RPC.
  const existing = !continuation && question.answered
    ? workspace.answers?.filter(answer => answer.question_id === question.id && (!reviewAnswerId || answer.id===reviewAnswerId))
    : null;
  const savedMediaItems=useMemo(()=>(workspace.answers || [])
    .filter(a=>a.question_id===question.id && (!reviewAnswerId || a.id===reviewAnswerId))
    .flatMap(a=>a.media || []).filter(m=>['audio','photo'].includes(m.kind)),
  [workspace.answers,question.id,reviewAnswerId]);
  const [resolvedMedia,setResolvedMedia]=useState(null);
  const [mediaAttempt,retryMedia]=useState(0);
  const currentMedia=resolvedMedia?.items===savedMediaItems && resolvedMedia?.attempt===mediaAttempt
    ? resolvedMedia : null;
  const mediaLoading=Boolean(api && !savedMedia && savedMediaItems.length && !currentMedia);
  useEffect(()=>{
    if (!api || savedMedia || !savedMediaItems.length) return;
    let active=true;
    Promise.allSettled(savedMediaItems.map(async m=>({...m,url:await api.mediaUrl(m.kind,m.path)})))
      .then(results=>{
        if (!active) return;
        const rows=results.flatMap(result=>result.status==='fulfilled' ? [result.value] : []);
        setResolvedMedia({items:savedMediaItems,attempt:mediaAttempt,photos:rows.filter(m=>m.kind==='photo'),
          audio:rows.filter(m=>m.kind==='audio'),error:rows.length!==savedMediaItems.length});
      });
    return ()=>{active=false;};
  },[api,savedMedia,savedMediaItems,mediaAttempt]);
  const savedAnswerId = existing?.length === 1 ? existing[0].id : null;
  const savedReview = !continuation && question.answered ? {
    answer: { id:savedAnswerId, transcript_edited: (existing || []).map(answer => answer.text).filter(Boolean).join('\n\n') },
    photos: savedMedia?.photos || currentMedia?.photos || [], audio: savedMedia?.audio || currentMedia?.audio || [],
    loading:phase==='question' && mediaLoading,
    error:!savedMedia && currentMedia?.error,
    unavailable: !existing?.length,
  } : null;
  const startWriting=async()=>{
    if(question.answered){
      const {data,error}=await client.rpc('book_story_text_edit_context',{p:workspace.project_id,target:existing[0].id});
      if(error || !data){setError('保存済みの語りを読み込めませんでした。');return;}
      setWritingBase(data);
    }else setWritingBase(null);
    setPhase('writing');
  };
  const startAppend=async()=>{
    if(client.operator&&!client.assisted)return;
    if(confirmVoiceStart && !confirmVoiceStart())return;
    if(workspace.legacyOwner&&client.assisted){
      const answer=existing[0];
      setEdit({mode:'append',answerId:answer.id,questionId:question.id,baseText:answer.text||'',
        revision:answer.text_revision,audioPaths:(answer.media||[]).filter(item=>item.kind==='audio').map(item=>item.path)});
    }else if(api){
      const {data,error}=await client.rpc('family_voice_edit_context',{p:workspace.project_id,target:existing[0].id});
      if(error || data?.questionId!==question.id || data.audioPaths.length>=5){setError('録音を追加できませんでした。');return;}
      setEdit({...data,mode:'append'});
    }
    setPhase('recording');
  };
  const retryPhoto=()=>changePhoto(async()=>{
    if (question.answered && existing?.[0]) {
      const file=adapter.attachment?.file || adapter.pending?.file;
      if (file) await adapter.attachToAnswer(file,existing[0].id,savedReview.photos.length);
      await onRefresh?.();
    } else if(adapter.pending) await adapter.add(adapter.pending.file,photos.length);
  }).catch(()=>{});
  const continueWithoutFailedPhoto=()=>{
    adapter.pending=null;
    adapter.attachment=null;
    setPhotoState('saved');
  };
  const photoCount = question.answered ? savedReview?.photos.length || 0 : photos.length;
  const choosePhoto = adapter && photoCount < STORY_PHOTO_LIMIT && (!question.answered || savedReview?.answer.id)
    ? () => {
      nextPhotoPosition.current = photoCount;
      setSelectionLimit(STORY_PHOTO_LIMIT - photoCount);
      setPicker(true);
    } : undefined;
  const reviewPhotoProps={photos,onAddPhoto:choosePhoto,canCommitMedia:!adapter || photoState==='saved',
    photoSaveState:photoState,onPhotoRetry:retryPhoto,beforeProceed:draftPrivacyControl,saveLabel:voiceSaveLabel};
  const photoPicker = picker && createPortal(recordPicker ? <FamilyRecordPicker
    store={recordStore} personId={workspace.person_id} excludedIds={new Set()} max={selectionLimit}
    kind="photo" onlyRelated
    onClose={() => setRecordPicker(false)}
    onAdd={async (records) => {
      const files = await Promise.all(records.map(async record => {
        const blob = await recordStore.loadMedia(record);
        if (!blob?.size || !blob.type.startsWith('image/')) throw new Error('記録の写真を読み込めませんでした。');
        return new File([blob], record.title || '記録の写真', {type:blob.type});
      }));
      setRecordFiles(files);
      setRecordPicker(false);
    }}
  /> : <PhotoCorrectionFlow open answerGutters awaitCompletion
    initialFiles={recordFiles} selectionLimit={selectionLimit}
    onPickRecords={recordStore ? () => setRecordPicker(true) : null}
    onSkipFailedPhoto={continueWithoutFailedPhoto}
    onClose={() => { setPicker(false); setRecordFiles(null); }}
    onComplete={file => changePhoto(async () => {
      const position = nextPhotoPosition.current;
      if (position >= STORY_PHOTO_LIMIT) throw new Error(storyPhotoLimitMessage);
      if (question.answered) {
        await adapter.attachToAnswer(file, existing[0].id, position);
        try { await onRefresh?.(); }
        catch { setError('写真を保存しました。表示を更新するには、この語りを開き直してください。'); }
      } else {
        await adapter.add(file, position);
      }
      nextPhotoPosition.current++;
    })}/>,document.body);
  const recorder=phase==='recording' && (renderVoice ? renderVoice({
    onBack:closeRecording,onSaved:completeVoice,answerRpc,reviewPhotoProps,controlsOnly:Boolean(savedReview),
    registerExitGuard:guard=>{recordingBackRef.current=guard;},
  }) : <Scene_Recording question={current} progress={progress} userName={workspace.name} controlsOnly={Boolean(savedReview)}
      pairedQuestion onBack={closeRecording} registerExitGuard={guard=>{recordingBackRef.current=guard;}} onComplete={recorded}/>);
  const afterAnswer = phase === 'done' || phase === 'end';
  return <BookQuestionFlow.Provider value={true}><div className="family-recording-flow fixed inset-0 text-white overflow-y-auto"><div className={`max-w-[600px] mx-auto min-h-[100dvh] pb-6 flex flex-col${afterAnswer ? ' pt-6' : ''}`}>
    {error && <p role="alert" className="answer-flow-column text-rose-200 text-sm py-3">{error}</p>}
    {adapter && photoState==='failed' && !picker && <div className="answer-flow-column"><div className="answer-photo-recovery" role="alert">
      <p>写真の保存状態を確認できませんでした。</p>
      <button type="button" onClick={retryPhoto}>写真を再試行する</button>
      <button type="button" onClick={continueWithoutFailedPhoto}>未確認の写真を含めずに続ける</button>
    </div></div>}
    <div className={`flex-1 min-h-0${afterAnswer ? ' px-6' : ''}`}>
      {(phase==='question' || phase==='writing' || (phase==='recording' && savedReview)) && <Scene1_MyPage question={current} progress={progress} userName={workspace.name} onBack={backFromQuestion} questionNavigation={navigation}
        lightMode onPhoto={choosePhoto} photos={photos} photoSaveState={photoState}
        photoDisabled={photoState!=='saved' || photos.length>=3}
        onPhotoRetry={retryPhoto}
        onPhotoRemove={row=>changePhoto(()=>adapter.remove(row.id)).catch(()=>{})}
        beforePhotoFinish={draftPrivacyControl}
        writtenReview={writtenReview}
        savedExtraActions={savedAnswerId&&photoEnabled&&workspace.role==='subject'&&<StoryAudioFile disabled={client.operator==='view'||photoState==='saving'} onSave={async(file,seconds)=>{
          await attachPersonalAudio(client,userId,savedAnswerId,file,seconds);
          await onRefresh?.();
        }}/>}
        savedPrivacyControl={savedAnswerId ? onSavingChange => <SavedAnswerPrivacyControl key={savedAnswerId}
          client={client} projectId={workspace.project_id} answerId={savedAnswerId} onChanged={onRefresh}
          onSavingChange={onSavingChange}/> : undefined}
        onPhotoFinish={async()=>{
          if(lock.current)return;
          if(sessionStorage.getItem(`tateyoko:family-written-answer:${userId}:${workspace.project_id}:${question.id}`)){
            setPhase('writing');return;
          }
          lock.current=true;
          try{const r=await answerRpc('photo',{});if(r.error)throw r.error;await complete(r.data);}
          catch{setError('写真の回答を確定できませんでした。');}finally{lock.current=false;}
        }}
        onSavedMediaRetry={()=>retryMedia(attempt=>attempt+1)} editingSaved={phase==="writing"} savedAnswer={savedReview || (phase==="writing" ? {audio:[],photos} : null)} savedFinishLabel={savedFinishLabel} onSavedAnswerNext={next} recordingControls={recorder} onAppendVoice={existing?.length && (renderVoice || canProduce(workspace)) ? startAppend : undefined}
        onNext={client.operator&&!client.assisted?undefined:()=>{if (!confirmVoiceStart || confirmVoiceStart()) setPhase('recording');}} onWrite={canWrite ? startWriting : undefined} onEndToday={()=>setPhase('end')}/>}
      {phase==='writing' && canWrite && <WrittenAnswerEditor inline inlineBackRef={inlineBackRef} lightMode client={client} userId={userId}
        projectId={workspace.project_id} question={current} answer={writingBase} progressLabel={`${progress.currentIndex+1} / ${progress.total}`}
        photos={photos} photoSaveState={photoState} onPhoto={choosePhoto} onPhotoRetry={retryPhoto}
        sharedPersistence={{save:text=>writingBase ? client.rpc('family_edit_story',{p:workspace.project_id,answer_id:writingBase.id,style:'readable',body:text,expected:{style:writingBase.selected_style,body:writingBase.transcript_edited}}).then(result=>({...result,data:result.error?null:writingBase.id})) : answerRpc('save_supported_story_text',{input_book_project_id:workspace.project_id,
          input_user_question_id:question.id,input_text:text}),refresh:async()=>{await onRefresh?.();setPhase('question');}}}
        onClose={()=>setPhase('question')} onSaved={answerId=>complete(answerId,{written:true})}/>}
      {!savedReview && recorder}
      {phase==='review' && <Scene3_5_VoiceCheck questionView={{question:current,userName:workspace.name,storyProgress:progress,onBack:()=>setPhase('recording')}}
        existingAudio={edit?.mode==='append' ? savedReview?.audio : undefined} polishText={text=>polishBookText(client,workspace.project_id,current,text,true)} light {...reviewPhotoProps} data={data}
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
  </div></div></BookQuestionFlow.Provider>;
}
