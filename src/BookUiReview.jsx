import WrittenAnswerEditor from './WrittenAnswerEditor.jsx';
import {guestTrialRequest} from './lib/guestTrialApi.js';
import React from 'react';
import sampleRecording from './home/fixtures/synthetic-mic-review.wav?url';
import BookContentsPreview from './home/BookContentsPreview.jsx';
import SupporterContextFrame from './SupporterContextFrame.jsx';
import HomeInstall from './home/HomeInstall.jsx';
import {FirstStoryGuide} from './home/BookIntroPage.jsx';
import {
  Scene_Home,
  Scene_SettingsHome,
  Scene_OnboardingOverview,
  Scene_OnboardingPace,
  Scene_HajimariComplete,
  Scene_ThemeComplete,
  Scene_OwnStoryEntry,
  Scene_PurchaseSuccess,
  Scene_GiftPurchaseSuccess,
  Scene_GiftReceived,
  Scene_ThemeGuide,
  Scene_BookBuilder,
  Scene_StoryPages,
  Scene1_MyPage,
  Scene_Recording,
  Scene3_5_VoiceCheck,
  QuestionMicCheck,
  PhotoCorrectionFlow,
} from './App.jsx';
import { AnswerBodyEditor, AnswerPrivacyControl, AnswerReview, VoiceAnswerOptions } from './AnswerInputUI.jsx';
import { AnswerTextCandidate, AnswerTextFields, AnswerTextLayout } from './AnswerTextShared.jsx';
import TrialCompletionExperience from './TrialCompletionExperience.jsx';
import './book-question-font-review.css';

// TEST preview only. These are the production React scenes with inert, fictional props.
const screens = [
  ['home', '制作ホーム'],
  ['answer_journey', '問いから次の問いまで'],
  ['answer', '問いと回答方法'],
  ['answer_write', '文章で回答'],
  ['answer_voice', '音声で回答'],
  ['answer_review', '回答を振り返る'],
  ['entry', '物語の開始'],
  ['trial_done', '無料3問の完了'],
  ['purchase_done', '購入完了'],
  ['gift_done', 'ギフト購入完了'],
  ['gift_received', 'ギフト受け取り'],
  ['onboarding', '制作の案内'],
  ['pace', '制作ペース'],
  ['chapter', '章の完了'],
  ['guide', 'テーマの案内'],
  ['theme', 'テーマの完了'],
  ['stories', '保存した語り'],
  ['builder', 'BOOKの仕上げ'],
  ['settings', '設定・家族参加'],
];
const noop = () => {};
const previewQuestion = {
  user_question_id: 'preview-question', sequence_order: 1, chapterPosition:1,
  content: '子どもの頃、夢中だったことは何ですか？',
  theme_code: 'childhood', theme_order: 1,
  prompt_hint: '思い浮かぶ一場面から話してください。',
  reassurance_text: '短くても大丈夫です。',
};
const previewQuestionLengths = {
  short: 'その頃、どんな遊びが好きでしたか？',
  standard: '子どもの頃の家や、その周りで覚えている風景を教えてください。',
  long: '旅や日々の習慣、家庭の味など、暮らしの中で残しておきたい思い出はありますか？',
};
const open = key => {
  const params = new URLSearchParams(window.location.search);
  params.set('book_ui_review', key);
  window.location.assign(`?${params}`);
};
const questionFontOptions = [
  ['a', 'A｜基準', 'Noto Serif JP · 500'],
  ['b', 'B｜少し太め', 'Noto Serif JP · 550'],
  ['c', 'C｜さらに少し太め', 'Noto Serif JP · 600'],
];

function QuestionFontComparison() {
  return <main className="book-question-font-review">
    <a href="?book_ui_review=index">← 画面一覧</a>
    <h1>質問文の太さを比べる</h1>
    <p>3案とも同じ質問・画面幅・明朝体です。スマートフォンでは左右にスワイプして比較できます。変更するのは質問文の太さだけです。</p>
    <div className="book-question-font-review__screens">
      {questionFontOptions.map(([key, label, font]) => <section key={key} aria-label={label}>
        <div className="book-question-font-review__heading"><strong>{label}</strong><span>{font}</span></div>
        <iframe title={label} src={`?book_ui_review=answer&question_font=${key}`} />
        <a href={`?book_ui_review=answer&question_font=${key}`}>画面全体を見る ↗</a>
      </section>)}
    </div>
  </main>;
}

function QuestionLayoutComparison() {
  const cases = [['short', '短い質問'], ['standard', '標準的な質問'], ['long', '長い質問']];
  return <main className="book-question-font-review">
    <a href="?book_ui_review=index">← 画面一覧</a>
    <h1>質問画面 A・B 比較</h1>
    <p>現行BOOKの質問を使用。Aは枠なし、Bは薄い背景です。スマートフォンでは各組を左右にスワイプできます。</p>
    <div className="book-question-layout-compare">
      {cases.map(([key, label]) => <section key={key} aria-label={label}>
        <h2>{label} <small>{previewQuestionLengths[key].length}文字</small></h2>
        <div className="book-question-layout-compare__pair">
          {['a', 'b'].map(style => <div className="book-question-layout-compare__variant" key={style}>
            <div className="book-question-font-review__heading"><strong>{style.toUpperCase()}｜{style === 'a' ? '枠なし' : '薄い背景'}</strong><span>Noto Serif JP · 550</span></div>
            <iframe title={`${label} ${style.toUpperCase()}案`} src={`?book_ui_review=answer&question_length=${key}&question_style=${style}`} />
            <a href={`?book_ui_review=answer&question_length=${key}&question_style=${style}`}>画面全体を見る ↗</a>
          </div>)}
        </div>
      </section>)}
      <a href="?book_ui_review=answer&question_length=long&question_style=a&text_scale=large">長い質問を拡大文字で見る ↗</a>
    </div>
  </main>;
}

function QuestionSizeComparison() {
  const cases = [['short', '短い質問'], ['standard', '標準的な質問'], ['long', '最長の質問']];
  const sizes = [['100', 'A｜100％'], ['95', 'B｜95％'], ['92', 'C｜92％']];
  return <main className="book-question-font-review">
    <a href="?book_ui_review=index">← 画面一覧</a>
    <h1>質問文の大きさを比べる</h1>
    <p>採用した薄い背景のカードを共通にし、質問文の文字サイズだけを比較します。現行BOOKの質問を使用しています。</p>
    <div className="book-question-layout-compare">
      {cases.map(([key, label]) => <section key={key} aria-label={label}>
        <h2>{label} <small>{previewQuestionLengths[key].length}文字</small></h2>
        <div className="book-question-layout-compare__pair">
          {sizes.map(([size, heading]) => <div className="book-question-layout-compare__variant" key={size}>
            <div className="book-question-font-review__heading"><strong>{heading}</strong><span>Noto Serif JP · 550</span></div>
            <iframe title={`${label} ${heading}`} src={`?book_ui_review=answer&question_length=${key}&question_style=b&question_size=${size}`} />
            <a href={`?book_ui_review=answer&question_length=${key}&question_style=b&question_size=${size}`}>画面全体を見る ↗</a>
          </div>)}
        </div>
      </section>)}
    </div>
  </main>;
}

function AnswerWritingPreview() {
  const [body, setBody] = React.useState('');
  const [showStyles, setShowStyles] = React.useState(false);
  const [status, setStatus] = React.useState('プレビュー · 入力内容は保存されません');
  return <AnswerTextLayout question={previewQuestion} theme="幼い頃" progress="1 / 30"
    light onBack={() => open('answer')}>
    <AnswerTextFields value={body} onChange={setBody} status={status}
      showStyles={showStyles} onToggleStyles={() => setShowStyles(value => !value)}
      onPolish={() => setStatus('プレビューではAI処理を実行しません')}
      onSave={() => { setStatus('プレビューでは保存しません'); open('answer_review'); }} />
  </AnswerTextLayout>;
}

const lockPreviewText='朝は窓を開けて、鉢植えに水をやるのが日課でした。';

function MicQuestionPreview({showReview=false, walkthrough=false, nextQuestion=false, onAdvance,
  onVoiceComplete=onAdvance, voiceSaveLabel=onVoiceComplete ? '保存・次へ' : undefined, lockPreview}) {
  const [stage,setStage]=React.useState(showReview?'review':'question');
  const [segments,setSegments]=React.useState(showReview?[{url:sampleRecording,duration:4}]:[]);
  const [reviewText,setReviewText]=React.useState(showReview?'朝は窓を開けて、鉢植えに水をやるのが日課でした。':'');
  const [saved,setSaved]=React.useState(()=>lockPreview?.saved ? {
    answer:{id:'sample',text_revision:1,transcript_edited:lockPreview.text},audio:[],photos:[],
  } : null);
  const [editing,setEditing]=React.useState(false);
  const [writtenReview,setWrittenReview]=React.useState(false);
  const [photos,setPhotos]=React.useState([]);
  const [photoOpen,setPhotoOpen]=React.useState(false);
  const [choice,setChoice]=React.useState(null);
  const [append,setAppend]=React.useState(null);
  const [candidate,setCandidate]=React.useState(null);
  const [busy,setBusy]=React.useState(false);
  const [message,setMessage]=React.useState('');
  const [locked,setLocked]=React.useState(lockPreview?.saved ? lockPreview.locked : false);
  const canChangeLock=lockPreview && lockPreview.role!=='helper';
  const privacyControl=canChangeLock && <AnswerPrivacyControl locked={locked} onChange={value=>{
    setLocked(value);
    if(saved)lockPreview.onSaved({locked:value,text:saved.answer.transcript_edited});
  }}/>;
  const exitGuard=React.useRef(null);
  const session=React.useRef(null);
  const request=async (action,params)=>{
    const endpoint='https://zpswxefgfabzvxdbtyvq.supabase.co';
    if (!session.current) session.current=(await guestTrialRequest(endpoint,'start',{})).sessionToken;
    return guestTrialRequest(endpoint,action,{sessionToken:session.current,questionId:'TY_TRIAL_CHILDHOOD01',...params});
  };
  const polish=async text=>{
    const result=await request('polish',{text,style:'narrative'});
    if(!result.candidate?.trim())throw Error('文章を整えられませんでした。');
    return result.candidate;
  };
  const join=(base,addition)=>[base,addition].filter(Boolean).join('\n\n');
  const writeBody=text=>setSaved(value=>({...value,answer:{
    ...value.answer,transcript_edited:text,text_revision:value.answer.text_revision+1
  }}));

  const refine=async scope=>{
    setBusy(true);setMessage('');
    try {
      const source=scope==='addition' ? append.text : saved.answer.transcript_edited;
      setCandidate({original:source,text:await polish(source),scope});
      setChoice(null);
    } catch {
      setMessage('文章を整えられませんでした。もう一度お試しください。');
    } finally {setBusy(false);}
  };
  const applyCandidate=()=>{
    if(candidate.scope==='addition'){
      writeBody(join(append.base,candidate.text));
      setAppend({...append,text:candidate.text});
    } else {
      writeBody(candidate.text);
      setAppend(null);
    }
    setCandidate(null);
  };
  const urls=React.useRef(new Set());
  React.useEffect(()=>()=>{for(const url of urls.current) URL.revokeObjectURL(url);},[]);
  const transcribe=async (text,blob)=>{
    if(text.trim() || !blob)return text.trim();
    await request('save',{audio:blob});
    return (await request('transcribe',{})).transcript?.trim() || '';
  };
  const recorded=async (text,duration,url,blob)=>{
    let transcript=text;
    if(walkthrough){
      setBusy(true);setMessage('');
      try {transcript=await transcribe(text,blob);}
      catch {setMessage('文字起こしを利用できませんでした。録音は残っています。');}
      finally {setBusy(false);}
    }
    urls.current.add(url);
    setSegments(previous=>[...previous,{url,duration}]);
    setReviewText(previous=>[previous,transcript].filter(Boolean).join('\n\n'));
    setStage('review');
  };
  const recordAddition=async (text,duration,url,blob)=>{
    urls.current.add(url);
    setBusy(true);setMessage('');
    let addition=text.trim();
    if(!addition && blob){
      try {
        addition=await transcribe(text,blob);
      } catch {
        setMessage('録音は残しました。文字起こしができなかったため、「書き込む」で文章を加えられます。');
      }
    }
    const base=saved.answer.transcript_edited;
    setSaved(value=>({...value,
      answer:{...value.answer,text_revision:value.answer.text_revision+1,transcript_edited:join(base,addition)},
      audio:[...value.audio,{url,meta_json:{duration_seconds:duration}}]
    }));
    setAppend(addition ? {base,text:addition} : null);
    setStage('question');setBusy(false);
  };
  const finish=(text=reviewText)=>{
    lockPreview?.onSaved({locked,text});
    setSaved({answer:{id:'sample',text_revision:(saved?.answer.text_revision || 0)+1,transcript_edited:join(saved?.answer.transcript_edited,text)},
      audio:[...(saved?.audio || []),...segments.map(item=>({url:item.url,meta_json:{duration_seconds:item.duration}}))],photos});
    setSegments([]);setReviewText('');setStage('question');
  };
  const restartQuestion=()=>{
    if(!window.confirm('この問いの文章と録音音声をすべて削除し、同じ問いの最初の画面に戻ります。削除すると元に戻せません。語り直しますか？'))return;
    for(const item of saved.audio) sessionStorage.removeItem('book:voice-edit:'+item.url);
    const draftPrefix=`tateyoko:family-written-answer:preview:${draftProject}:${question.user_question_id}:sample:`;
    for(const key of Object.keys(sessionStorage)){
      if(key.startsWith(draftPrefix))sessionStorage.removeItem(key);
    }
    for(const {url} of saved.audio){
      if(urls.current.delete(url))URL.revokeObjectURL(url);
    }
    setAppend(null);setChoice(null);setCandidate(null);setMessage('');
    setSaved(null);setReviewText('');setSegments([]);setEditing(false);setWrittenReview(false);setStage('question');
  };
  const question=React.useMemo(()=>({...previewQuestion,theme_code:'ty_theme_living',theme_order:4,chapterPosition:nextQuestion?2:1,
    user_question_id:nextQuestion?'living-14':'living-13',sequence_order:nextQuestion?14:13,
    content:nextQuestion?'その住まいで、よく思い出す日々の楽しみは何ですか？':'これまで暮らした中で、特に思い出深い住まいはどこですか？',
    prompt_hint:'家の様子や、一緒に暮らしていた方、その場所での出来事をお話しください。',
    reassurance_text:'今の住まいのお話でも大丈夫です。'}),[nextQuestion]);
  const props={question,userName:'あなた',storyProgress:{currentIndex:question.sequence_order-1,total:30}};
  const draftProject=walkthrough?'answer-journey':'mic-review';
  const reviewingRecording=walkthrough && stage==='review';
  const editingFirstAnswer=walkthrough && editing && !saved;
  const displayedAnswer=saved && locked && lockPreview?.role==='helper'
    ? {unavailable:true,audio:[],photos:[]} : saved || (editingFirstAnswer ? {audio:[],photos} : null);
  const inlineRecording=saved && stage==='append-record';
  const toggleChoice=()=>setChoice(previous=>previous ? null : append ? 'refine' : 'voice');
  const voiceOptions=choice==='voice' && <VoiceAnswerOptions
    onAppend={()=>{setChoice(null);setStage('append-record');}}
    onRestart={restartQuestion}
    restartLabel={<>文章、音声を<br/>リセットして語り直す</>}/>;
  const extraActions=<div className="book-answer-append-actions w-full" aria-busy={busy}>
    {choice==='refine' && <div className="answer-entry-choices" role="group" aria-label="整える範囲を選ぶ">
      <button type="button" className="col-span-full" disabled={busy} onClick={()=>refine('addition')}>足した内容だけ整える</button>
      <button type="button" className="col-span-full" disabled={busy} onClick={()=>refine('whole')}>文章全体を一緒に整える</button>
    </div>}
    {busy && <p role="status">文章を整えています…</p>}
    {message && <p role="status">{message}</p>}
    {candidate && <AnswerTextCandidate light candidate={candidate}
      onUse={applyCandidate} onDiscard={()=>setCandidate(null)}/>}
  </div>;
  return <div className="app-container app-container--book-light">
    {(stage==='question' || inlineRecording) ? <Scene1_MyPage {...props} lightMode editingSaved={editing} savedAnswer={displayedAnswer}
      onBack={busy ? undefined : editing ? ()=>setEditing(false) : inlineRecording ? ()=>exitGuard.current ? exitGuard.current(()=>setStage('question')) : setStage('question')
        : choice || candidate ? ()=>{setChoice(null);setCandidate(null);}
        : ()=>open('index')}
      onNext={()=>setStage(walkthrough && segments.length ? 'review' : 'check')}
      onAppendVoice={busy || candidate ? undefined : toggleChoice}
      savedVoiceLabel={append ? "整える" : undefined}
      savedVoiceIcon={append ? <span aria-hidden="true">✦</span> : undefined}
      savedVoiceOptions={voiceOptions}
      savedExtraActions={extraActions} expandSavedBody={Boolean(append)}
      writtenReview={writtenReview}
      savedPrivacyControl={saved ? ()=>privacyControl : undefined}
      recordingControls={inlineRecording ? <Scene_Recording {...props} lightMode controlsOnly
          registerExitGuard={guard=>{exitGuard.current=guard;}} onBack={()=>setStage('question')} onComplete={recordAddition}/>
        : undefined}
      photos={photos} photoSaveState={photos.length ? 'saved' : 'idle'}
      beforePhotoFinish={privacyControl}
      onPhotoFinish={()=>finish('')}
      photoDisabled={photos.length>=3}
      savedFinishLabel={writtenReview ? (voiceSaveLabel==='保存・戻る' ? '保存・戻る' : '保存して次へ') : onAdvance ? '次の問いへ' : '画面一覧に戻る'}
      onSavedAnswerNext={()=>{if(!busy && !candidate)(
        (writtenReview ? onVoiceComplete : onAdvance) || (()=>open('index'))
      )();}}
      onWrite={busy || candidate ? undefined : ()=>{setChoice(null);saved || walkthrough ? setEditing(true) : open('answer_write');}}
      onPhoto={busy || candidate ? undefined : ()=>walkthrough ? setPhotoOpen(true) : open('contents')}/> :
     stage==='check' ? <QuestionMicCheck {...props} onBack={()=>setStage('question')} onComplete={()=>setStage('record')}/> :
     stage==='record' ? <Scene_Recording {...props} lightMode pairedQuestion onBack={busy ? undefined : ()=>setStage(segments.length?'review':'question')} onComplete={recorded}/> :
     <Scene3_5_VoiceCheck light allowEmptyTranscript polishText={polish}
       questionView={reviewingRecording ? {...props,onBack:()=>setStage('question')} : undefined}
       saveLabel={voiceSaveLabel}
       beforeProceed={privacyControl}
       photos={photos} onAddPhoto={walkthrough && photos.length<3 ? ()=>setPhotoOpen(true) : undefined}
       data={{audioUrl:segments.at(-1)?.url,audioSegments:segments,duration:segments.reduce((sum,s)=>sum+s.duration,0),
         editedText:reviewText,addMoreCount:segments.length-1}}
       onUpdateText={(_,text)=>setReviewText(text)} onAddMore={()=>setStage('record')}
       onRetry={()=>{setSegments([]);setReviewText('');setStage('record');}}
       onProceed={()=>{finish();onVoiceComplete?.();}} errorMessage={message}/>}
    {editing && <WrittenAnswerEditor inline={Boolean(displayedAnswer)} lightMode projectId={draftProject} userId="preview"
      question={question} answer={saved?.answer} photos={saved ? [] : photos}
      sharedPersistence={{polish, save:async text=>{
        if(saved)writeBody(text);
        else finish(text);
        setAppend(null);
        return {data:'sample'};
      }}} onSaved={()=>{setEditing(false);setWrittenReview(true);}} onClose={()=>setEditing(false)}/>}
    {walkthrough && <PhotoCorrectionFlow open={photoOpen} answerGutters onClose={()=>setPhotoOpen(false)} onComplete={file=>{
      const url=URL.createObjectURL(file);
      urls.current.add(url);
      const next=[...photos,{url}];
      setPhotos(next);
      setSaved(value=>value ? {...value,photos:next} : value);
      setPhotoOpen(false);
    }}/>}
  </div>;
}

function AnswerLockPreview(){
  const [role,setRole]=React.useState('facilitator');
  const [screen,setScreen]=React.useState('voice');
  const [sample,setSample]=React.useState({locked:true,text:lockPreviewText});
  const [nextQuestion,setNextQuestion]=React.useState(false);
  const [returned,setReturned]=React.useState(false);
  const tab=new URLSearchParams(window.location.search).get('return_tab');
  const returnTab=tab==='questions' || tab==='stories' ? tab : null;
  if(returned) return <BookContentsPreview initialTab={returnTab}/>;
  return <div className="book-user-light">
    <div className="mx-auto flex max-w-[600px] flex-wrap gap-x-4 gap-y-2 px-4 py-3">
      <label>権限 <select value={role} onChange={event=>setRole(event.target.value)}>
        <option value="subject">本人</option>
        <option value="facilitator">制作管理者</option>
        <option value="co_manager">共同管理者</option>
        <option value="helper">お手伝い</option>
      </select></label>
      <label>画面 <select value={screen} onChange={event=>{setNextQuestion(false);setScreen(event.target.value);}}>
        <option value="voice">録音後・保存前</option>
        <option value="new">新規の問い</option>
        <option value="saved">保存済みの語り</option>
      </select></label>
    </div>
    <MicQuestionPreview key={`${role}:${screen}:${nextQuestion}`} showReview={screen==='voice'} walkthrough nextQuestion={nextQuestion}
      onVoiceComplete={()=>{if(returnTab)setReturned(true);else {setNextQuestion(true);setScreen('new');}}}
      voiceSaveLabel={returnTab ? '保存・戻る' : '保存・次へ'}
      lockPreview={{role,...sample,saved:screen==='saved',onSaved:setSample}}/>
  </div>;
}

function BookProductionHeaderPreview(){
  const [role,setRole]=React.useState('facilitator');
  const [screen,setScreen]=React.useState('home');
  const [draft,setDraft]=React.useState(lockPreviewText);
  const [locked,setLocked]=React.useState(false);
  const openScreen=next=>{
    setScreen(next);
    window.scrollTo(0,0);
  };
  const home=()=>openScreen('home');
  const question=()=>openScreen('question');
  const onReturn=()=>{
    if(screen==='home') {window.location.assign('/app');return;}
    home();
  };
  const props={question:previewQuestion,userName:'紡木 誠',progress:{currentIndex:0,total:3}};
  const views={
    home: <Scene_Home userName={props.userName} questionSet={[previewQuestion]} currentIndex={0}
      onStartTalking={question} onOpenQuestionLibrary={()=>openScreen('contents')}
      onOpenBookBuilder={()=>openScreen('builder')} />,
    question: <Scene1_MyPage {...props} lightMode onBack={home} onNext={()=>openScreen('recording')}
      onWrite={()=>openScreen('writing')} />,
    recording: <Scene_Recording {...props} lightMode pairedQuestion onBack={question}
      onComplete={()=>openScreen('review')} />,
    writing: <Scene1_MyPage {...props} lightMode onBack={question} editingSaved
      savedAnswer={{audio:[],photos:[]}}
      draftBodyEditor={<AnswerBodyEditor label="語りの本文" value={draft} onChange={setDraft}/>} />,
    review: <Scene3_5_VoiceCheck light questionView={{...props,onBack:question}}
      data={{editedText:draft,audioUrl:sampleRecording,duration:4}}
      onUpdateText={(_,value)=>setDraft(value)} onProceed={question}
      beforeProceed={role!=='helper' && <AnswerPrivacyControl locked={locked} onChange={setLocked}/>} />,
    contents: <BookContentsPreview initialTab="questions" />,
    builder: <Scene_BookBuilder user={{id:'header-preview',name:props.userName}} readOnly
      initialBookStories={[]} initialBookMediaByAnswerId={{}} onBack={home} />,
  };
  return <div className="app-container--book-light mx-auto max-w-[600px]">
    <div className="flex flex-wrap gap-x-4 gap-y-2 px-4 py-3">
      <label>役割 <select value={role} onChange={event=>setRole(event.target.value)}>
        <option value="subject">本人</option>
        <option value="facilitator">制作管理者</option>
        <option value="co_manager">共同管理者</option>
        <option value="helper">お手伝い</option>
      </select></label>
      <label>画面 <select value={screen} onChange={event=>openScreen(event.target.value)}>
        <option value="home">BOOK制作ホーム</option>
        <option value="question">質問と回答方法</option>
        <option value="recording">録音</option>
        <option value="writing">書き込み中</option>
        <option value="review">録音後・保存前</option>
        <option value="contents">質問と収録内容</option>
        <option value="builder">BOOKの仕上げ</option>
      </select></label>
    </div>
    <SupporterContextFrame key={screen} embedded guardNavigation name={props.userName} role={role}
      compactQuestion={['question','recording','writing','review'].includes(screen)}
      returnDestination={screen==='home' ? '家族アプリ' : 'BOOKホーム'}
      confirmBeforeReturn={screen==='review' || (screen==='writing' && Boolean(draft.trim()))}
      onReturn={onReturn}>
      {views[screen]}
    </SupporterContextFrame>
  </div>;
}

function AnswerJourneyPreview(){
  const [nextQuestion,setNextQuestion]=React.useState(false);
  const journey=<MicQuestionPreview key={String(nextQuestion)} walkthrough nextQuestion={nextQuestion}
    onAdvance={nextQuestion ? undefined : ()=>setNextQuestion(true)}
    onVoiceComplete={nextQuestion ? ()=>open('index') : ()=>setNextQuestion(true)}
    voiceSaveLabel={nextQuestion ? '保存・戻る' : '保存・次へ'}/>;
  if (new URLSearchParams(window.location.search).get('with_family_header') !== '1') return journey;
  return <div className="app-container--book-light">
    <SupporterContextFrame name="紡木 誠" role="facilitator" returnDestination="家族アプリ"
      compactQuestion onReturn={() => open('index')}>{journey}</SupporterContextFrame>
  </div>;
}

export default function BookUiReview({ screen }) {
  if (screen === 'home_install') {
    const guide = new URLSearchParams(window.location.search).get('guide');
    return <HomeInstall name="紡木 誠" initialGuide={guide === 'android' ? 'android' : 'ios'} onDone={() => open('index')}/>;
  }
  if (screen === 'first_story') return <FirstStoryGuide name="紡木 誠"
    onStart={() => open('answer')} onHome={() => open('home')}/>;
  if (screen === 'book_header') return <BookProductionHeaderPreview/>;
  if (screen === 'answer_lock') return <AnswerLockPreview/>;
  if (screen === 'answer_journey') return <AnswerJourneyPreview/>;
  if (screen === 'mic_review') return <MicQuestionPreview showReview/>;
  if (screen === 'mic') return <MicQuestionPreview/>;
  if (screen === 'contents') return <BookContentsPreview/>;
  if (screen === 'question_fonts') return <QuestionFontComparison />;
  if (screen === 'question_layout') return <QuestionLayoutComparison />;
  if (screen === 'question_sizes') return <QuestionSizeComparison />;
  if (!screen || screen === 'index' || !screens.some(([key]) => key === screen)) {
    return <main className="book-ui-review-index">
      <p>画面確認用プレビュー · 架空データ</p>
      <h1>BOOK利用者画面</h1>
      <p>実際のReact画面を表示します。注文・保存・通知は行いません。</p>
      <nav aria-label="確認する画面">{screens.map(([key, label]) =>
        <a key={key} href={`?book_ui_review=${key}`}>{label} <span aria-hidden="true">›</span></a>
      )}
        <a href="?book_ui_review=answer_lock">語りのロック・解除 <span aria-hidden="true">›</span></a>
        <a href="?book_ui_review=book_header">BOOK制作のヘッダー <span aria-hidden="true">›</span></a>
        <a href="?book_ui_review=home_install">ホーム画面への追加案内 <span aria-hidden="true">›</span></a>
        <a href="?book_ui_review=first_story">最初の問いの案内 <span aria-hidden="true">›</span></a>
        <a href="?book_ui_review=question_fonts">質問文の太さ A・B・C 比較 <span aria-hidden="true">›</span></a>
        <a href="?book_ui_review=question_layout">質問画面の余白・長さ比較 <span aria-hidden="true">›</span></a>
        <a href="?book_ui_review=question_sizes">質問文の大きさ A・B・C 比較 <span aria-hidden="true">›</span></a>
        <a href="/?app=1&entry=purchase">商品選択・認証入口 <span aria-hidden="true">›</span></a>
        <a href="/?commerce_review_preview=1">注文の最終確認 <span aria-hidden="true">›</span></a>
      </nav>
    </main>;
  }

  const reviewParams = new URLSearchParams(window.location.search);
  const questionLength = reviewParams.get('question_length');
  const questionOverride = ['answer', 'answer_voice'].includes(screen) ? reviewParams.get('question_text') : null;
  const reviewQuestion = questionOverride && questionOverride.length <= 160
    ? { ...previewQuestion, content: questionOverride }
    : Object.hasOwn(previewQuestionLengths, questionLength)
    ? { ...previewQuestion, content: previewQuestionLengths[questionLength] }
    : previewQuestion;
  const view = {
    home: <Scene_Home userName="紡木 誠" questionSet={[]} currentIndex={0}
      onStartTalking={noop} onStartPhotoStory={noop} onOpenQuestionLibrary={noop}
      onOpenStoryPages={noop} onOpenBookBuilder={noop} onOpenSettings={noop}
      onOpenShelf={noop} onShareWithFriend={noop} />,
    answer: <Scene1_MyPage question={reviewQuestion} lightMode userName="紡木 誠"
      progress={{ currentIndex: 0, total: 30 }}
      onBack={() => open('home')} onNext={() => open('answer_voice')}
      onWrite={() => open('answer_write')} onPhoto={noop} onEndToday={() => open('home')} />,
    answer_write: <AnswerWritingPreview />,
    answer_voice: <Scene_Recording question={reviewQuestion} lightMode pairedQuestion userName="紡木 誠"
      progress={{ currentIndex: 0, total: 30 }} onBack={() => open('answer')}
      onComplete={() => open('answer_review')} />,
    answer_review: <div className="book-ui-review-answer"><h1>この問いの語り</h1>
      <AnswerReview body="家族と出かけた海のことを、今でもよく覚えています。"
        showChoices onVoice={() => open('answer_voice')} onWrite={() => open('answer_write')}
        onPhoto={noop} canFinish onFinish={() => open('home')} />
    </div>,
    entry: <Scene_OwnStoryEntry onBack={noop} onTryFree={noop} onPurchase={noop} />,
    trial_done: <TrialCompletionExperience
      stories={[
        { id: 'preview-1', question: '子どもの頃、夢中だったことは何ですか？', text: '家族で出かけた海のことを、今でもよく覚えています。', audio: [], photos: [], state: 'ready' },
        { id: 'preview-2', question: '忘れられない出会いはありますか？', text: '友人と出会った日のことが、今も心に残っています。', audio: [], photos: [], state: 'ready' },
        { id: 'preview-3', question: 'これまで大切にしてきたことは何ですか？', text: '身近な人と過ごす時間を大切にしてきました。', audio: [], photos: [], state: 'ready' },
      ]}
      subjectName="紡木 誠" quote={{ amount_total: 35000 }} reviewOnly onPurchase={noop} onFinish={noop} />,
    purchase_done: <Scene_PurchaseSuccess onContinue={noop} />,
    gift_done: <Scene_GiftPurchaseSuccess order={{}} gift={{ recipient_name: '紡木 由美' }} onFinish={noop} />,
    gift_received: <Scene_GiftReceived preview={{ recipient_name: '紡木 由美', purchaser_name: '紡木 誠', gift_message: '家族の物語を、一緒に残していこう。' }} onContinue={noop} />,
    onboarding: <Scene_OnboardingOverview onNext={noop} />,
    pace: <Scene_OnboardingPace onNext={noop} />,
    chapter: <Scene_HajimariComplete onContinue={noop} />,
    guide: <Scene_ThemeGuide onContinue={noop} />,
    theme: <Scene_ThemeComplete completedTheme={{ order: 1, label: '幼い頃', completion: '思い出に、最初の言葉が重なりました。' }}
      hasNextTheme onContinue={noop} onMore={noop} onRequestFamilyMemory={noop} />,
    stories: <Scene_StoryPages user={null} foundation={{ project: {} }}
      questionSet={[{ id: 'preview-question', sequence_order: 1, content: '幼い頃、夢中になっていたことは何ですか？', theme_code: 'childhood' }]}
      adminPreview={{ storyRows: [{ id: 'preview-answer', sequence_order: 1, transcript_edited: '家族で出かけた海のことを、今でもよく覚えています。', created_at: '2026-11-26T00:00:00.000Z' }], mediaByAnswerId: {} }}
      onOpenLifeOutline={noop} onTalkMore={noop} onEditRecord={noop} onBack={noop} />,
    builder: <Scene_BookBuilder user={{ id: 'preview', name: '紡木 誠' }}
      readOnly initialBookStories={[]} initialBookMediaByAnswerId={{}} onBack={noop} />,
    settings: <Scene_SettingsHome onBack={noop} onOpenDelivery={noop} onOpenPrivacy={noop}
      onOpenSupporters={noop} onOpenProfile={noop} onOpenContract={noop} />,
  }[screen];
  const questionFont = screen === 'answer' ? reviewParams.get('question_font') : null;
  const questionStyle = screen === 'answer' ? reviewParams.get('question_style') : null;
  const questionSize = screen === 'answer' ? reviewParams.get('question_size') : null;
  const largeText = screen === 'answer' && reviewParams.get('text_scale') === 'large';
  const showGuideHeader = screen === 'guide';
  return <>
    <div className={`app-container app-container--book-light book-ui-review-scene${showGuideHeader ? ' app-container--supported-story' : ''}${['a', 'b', 'c'].includes(questionFont) ? ` book-question-font--${questionFont}` : ''}${['a', 'b'].includes(questionStyle) ? ` book-question-layout--${questionStyle}` : ''}${['100', '95', '92'].includes(questionSize) ? ` book-question-size--${questionSize}` : ''}${largeText ? ' book-ui-review-scene--large-text' : ''}`}>
      {showGuideHeader && <SupporterContextFrame headerOnly name="紡木 誠" returnDestination="BOOKホーム" onReturn={() => open('home')} />}
      {view}
    </div>
    <a className={`book-ui-review-back${screen === 'answer' ? ' book-ui-review-back--question' : ''}`} href="?book_ui_review=index">画面一覧</a>
  </>;
}
