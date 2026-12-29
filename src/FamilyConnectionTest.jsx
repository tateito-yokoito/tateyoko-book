import StoryRequestComposer from './StoryRequestComposer.jsx';
import { storyRequestWorkspaceQuestions } from './lib/storyRequestComposerProgress.js';
import { BOOK_CURRICULUM_VERSION, BOOK_MAIN_THEMES, curriculumQuestion } from './lib/bookCurriculum.js';
import { interviewAddonHref } from './BookInterviewAddon.jsx';
import BookLoading from './BookLoading.jsx';
import {BookParticipantEntry} from './BookParticipantRoles.jsx';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import SupporterContextFrame from './SupporterContextFrame.jsx';
import {createFamilyApi, familyInvitationUrl, japaneseMobile, canProduce} from './lib/familyConnection.js';
import {familyAuthFeedback} from './lib/familyAuthFeedback.js';
import './family-connection-test.css';
import BookChapterEnd from './BookChapterEnd.jsx';
import BookJourneyEnd from './BookJourneyEnd.jsx';
import {adjacentBookQuestions,bookChapter,nextInChapter} from './lib/bookChapter.js';
import BookContents, {bookContentsReturnLabels} from './home/BookContents.jsx';
import ApprovedHome from './home/ApprovedHome.jsx';
import HomeInstall, {installWasShown} from './home/HomeInstall.jsx';
import {FirstStoryGuide} from './home/BookIntroPage.jsx';
import {familyBookReviewMode, familyJourney} from './home/familyHomeModel.js';
import {familyApprovedHomeData} from './home/familyApprovedHomeData.js';
import {configureSkyClient,subscribeDailySky,refreshDailySky} from './home/liveSkies.js';
import {firstStoryGuideState, finishFirstStoryGuide, firstStoryDestination} from './home/firstStoryGuide.js';
import VideoStoryFlow from './VideoStoryFlow.jsx';
import {loadBookDeliveryPreference,rememberBookDeliveryReturn,takeBookDeliveryReturn} from './lib/familyDelivery.js';
import {takeLineNotificationReturn} from './lib/lineAuth.js';
import { familyInvitationEntry } from './FamilyInvitation.jsx';

// TEST-only adapter. Do not mount App's legacy Person/Project bootstrap here.
export default function FamilyConnectionTest({client, onOwnStory, returnDestination, returnHref, familyAppEntry = false, supportRole, deliveryAllowed = false, selectedProjectId, renderBook, renderRecording, renderSharedStories, renderSubjectStories, renderSupporterPhoto, renderPrivacy, renderStarting, renderSubjectPhoto, renderTheme, renderDelivery, fixtureUpload = false, allowProduction = false}) {
  const api = useMemo(() => createFamilyApi(client,{allowProduction}), [client,allowProduction]);
  const [session, setSession] = useState(undefined);
  const [list, setList] = useState([]), [workspace, setWorkspace] = useState(null);
  const [phone, setPhone] = useState(''), [code, setCode] = useState('');
  const [sent, setSent] = useState(false), [consent, setConsent] = useState(false);
  const [entry, setEntry] = useState('');
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [retryAfter, setRetryAfter] = useState(0);
  const [scene,setScene]=useState(()=>new URLSearchParams(location.search).get('family_scene')==='book'?'book':'home'), [sky,setSky]=useState(null);
  const [install,setInstall]=useState(false), [intent,setIntent]=useState(false);
  const [deliveryReturn,setDeliveryReturn]=useState('settings');
  const [bookDelivery,setBookDelivery]=useState(null);
  const [deliveryAttempt,retryDelivery]=useState(0);
  const [guideActive,setGuideActive]=useState(false);
  const [,refreshGuide]=useState(0);
  const [seconds,setSeconds]=useState(0);
  const actionLock=useRef(false), checkoutChecked=useRef(false);
  const loadedFor=useRef(''), identity=useRef(null);
  const [subjectName, setSubjectName] = useState(''), [createConsent, setCreateConsent] = useState(false);
  const creationKey = useRef(crypto.randomUUID());
  const [inviteUrl, setInviteUrl] = useState(''), [question, setQuestion] = useState('');
  const [videoStories,setVideoStories]=useState([]);
  const [together, setTogether] = useState(false), [text, setText] = useState('');
  const [blob, setBlob] = useState(null), [recording, setRecording] = useState(false);
  const [continuation, setContinuation] = useState(null), [playback, setPlayback] = useState(null);
  const recorder = useRef(null), stream = useRef(null), uploaded = useRef(null), cooldown = useRef(0);
  const [inviteToken, setInviteToken] = useState(() => {
    const token = new URLSearchParams(location.hash.slice(1)).get('connect');
    if (/^[a-f0-9]{64}$/.test(token || '')) {
      sessionStorage.setItem('family-connect-pending', token);
      history.replaceState(null, '', location.pathname + location.search);
      return token;
    }
    return sessionStorage.getItem('family-connect-pending') || '';
  });
  const run = async (task, authOperation = false) => {
    if (actionLock.current) return;
    actionLock.current=true;
    setBusy(true); setMessage('');
    try { await task(); } catch (error) {
      // Never display backend errors containing a token/phone or data from another Person.
      setMessage(authOperation ? familyAuthFeedback(error) : error?.name==='NotAllowedError' ? 'マイクの利用を許可してください。ブラウザの設定から変更できます。' : error?.message?.includes('rollout') ? 'TESTの接続準備中です。まだ接続を開始できません。' : '操作を完了できませんでした。入力と接続状態を確認し、もう一度お試しください。');
    } finally { setBusy(false); actionLock.current=false; }
  };
  useEffect(() => {
    if (!retryAfter) return;
    const timer = setTimeout(() => setRetryAfter(Math.max(0, Math.ceil((cooldown.current-Date.now())/1000))), 1000);
    return () => clearTimeout(timer);
  }, [retryAfter]);
  const open = async p => {
    const userId=identity.current;
    const next = await api.workspace(p);if(identity.current!==userId)return;setWorkspace(next);
    setQuestion(familyJourney(next).next?.id || '');
    setTogether(false);setInviteUrl('');setIntent(false);
    setBlob(null); uploaded.current = null; setContinuation(null); setPlayback(null); setText('');
    return next;
  };
  const reload = async selected => {
    const userId=identity.current;
    const items = await api.list();if(identity.current!==userId)return;setList(items);
    const requested=selectedProjectId || selected || new URLSearchParams(location.search).get('family_project')
      || new URLSearchParams(location.search).get('book_participation');
    if (requested && items.some(i=>i.project_id===requested)) await open(requested);
    else if(!selectedProjectId && items.length === 1 && items[0].role === 'subject') await open(items[0].project_id);
    else setWorkspace(null);
  };
  useEffect(() => {
    let mounted = true;
    const accept=next=>{if(!mounted)return;if(identity.current!==next?.user?.id){identity.current=next?.user?.id;loadedFor.current='';setWorkspace(null);setList([]);setBlob(null);setPlayback(null);setInviteUrl('');stream.current?.getTracks().forEach(t=>t.stop());}setSession(next);};
    client.auth.getSession().then(({data}) => accept(data?.session || null)).catch(()=>accept(null));
    const {data} = client.auth.onAuthStateChange((_event, next) => accept(next));
    return () => { mounted = false; data.subscription.unsubscribe(); stream.current?.getTracks().forEach(t=>t.stop()); };
  }, [client]);
  useEffect(() => {
    if (session && !inviteToken && !busy && loadedFor.current!==session.user.id) {
      loadedFor.current=session.user.id;run(() => reload());
    }
    // A connection claim is only executed by the explicit consent button.
  }, [session?.user?.id, inviteToken, busy]);
  useEffect(()=>{
    if(scene==='home')void refreshDailySky();
    window.scrollTo(0,0);
  },[scene]);
  useEffect(()=>{configureSkyClient(client);return subscribeDailySky(setSky,'home');},[client]);
  useEffect(()=>{
    if(!client.operator && workspace?.role==='subject' && session?.user && !installWasShown(session.user.id))setInstall(true);
  },[workspace?.role,session?.user?.id]);
  useEffect(()=>{setGuideActive(false);},[workspace?.person_id,session?.user?.id]);
  useEffect(()=>{
    if(!recording)return;
    const timer=setInterval(()=>setSeconds(s=>s+1),1000);
    return ()=>clearInterval(timer);
  },[recording]);
  useEffect(()=>{if(recording && seconds>=300)recorder.current?.stop();},[seconds,recording]);
  useEffect(()=>{
    if(!recording && !blob)return;
    const prevent=e=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',prevent);
    return ()=>window.removeEventListener('beforeunload',prevent);
  },[recording,blob]);
  useEffect(()=>{
    const params=new URLSearchParams(location.search), sid=params.get('session_id');
    if(!session || !workspace || checkoutChecked.current || params.get('checkout')!=='success' || !sid)return;
    checkoutChecked.current=true;
    run(async()=>{const {error,data}=await client.functions.invoke('sync-checkout-session',{body:{sessionId:sid}});if(error || data?.success===false)throw error||Error('sync');await open(workspace.project_id);setMessage('購入状態を確認しました。');
      history.replaceState(null,'',`/?app=1&family=1&family_project=${workspace.project_id}`);
    });
  },[session?.user?.id,workspace?.project_id]);
  const connect = async () => {
    const project = await api.claim(inviteToken, consent);
    sessionStorage.removeItem('family-connect-pending'); setInviteToken('');
    await reload(project); setMessage('接続できました。同じ物語の続きを、このスマートフォンで語れます。');
  };
  const startRecording = async () => {
    if (!question || (needsRecordingConsent && !together)) return;
    stream.current = await navigator.mediaDevices.getUserMedia({audio: true});
    const mime = ['audio/mp4','audio/webm;codecs=opus','audio/webm'].find(t => MediaRecorder.isTypeSupported(t));
    if (!mime) {stream.current.getTracks().forEach(t=>t.stop()); throw Error('録音に対応していません');}
    const instance = new MediaRecorder(stream.current, {mimeType: mime}); recorder.current = instance;
    const chunks = [];
    instance.ondataavailable = event => {if (event.data.size) chunks.push(event.data);};
    instance.onstop = () => { setBlob(new Blob(chunks, {type:mime})); setRecording(false); stream.current?.getTracks().forEach(t=>t.stop()); uploaded.current = null; };
    instance.onerror = () => { setRecording(false); stream.current?.getTracks().forEach(t=>t.stop()); setMessage('録音できませんでした。もう一度お試しください。'); };
    setBlob(null);setSeconds(0); instance.start(); setRecording(true);
  };
  const save = async () => {
    const savingUser=session.user.id;
    const guided=guideActive && workspace.role==='subject';
    uploaded.current ||= await api.reserve(workspace.project_id, blob, 'audio');
    await api.commitRecording(uploaded.current, question, text, continuation);
    if(identity.current!==savingUser)return;
    const refreshed=await open(workspace.project_id);if(!refreshed)return;
    if(workspace.role==='subject')finishFirstStoryGuide(session.user.id,workspace.person_id);
    refreshGuide(n=>n+1);setGuideActive(false);
    setScene(guided?'firstSaved':'home'); setMessage(guided?'':'語りを保存しました。');
  };
  const [contentsStory,setContentsStory]=useState(null);
  const [storyReturn,setStoryReturn]=useState('home');
  const [contentsTab,setContentsTab]=useState('questions');
  const openContentsStory=(id,origin='questions')=>{
    const answer=workspace?.answers.find(row=>row.id===id);
    if(!answer || !workspace.questions.some(q=>q.id===answer.question_id && q.available))return;
    if(origin==='questions')setContentsTab('stories');
    setContentsStory(id);setStoryReturn(origin);selectRecording(answer.question_id);
  };
  const returnFromContentsStory=()=>{setContentsStory(null);setScene(storyReturn);setStoryReturn('home');};
  const journey=workspace? familyJourney(workspace):null;
  const approvedHomeData=workspace?familyApprovedHomeData(workspace,journey):null;
  const producer=canProduce(workspace);
  const canManagePrivacy=workspace?.role==='subject' && !client.operator && Boolean(renderPrivacy);
  const reviewMode=Boolean(producer && renderBook && familyBookReviewMode(workspace, journey));
  const confirmationProjectId=client.operator!=='view' && reviewMode && journey?.mainComplete && workspace.confirmation?.can_start
    && !workspace.confirmation?.started_at ? workspace.project_id : null;
  useEffect(()=>{
    if(!confirmationProjectId)return;
    let live=true;
    api.startConfirmation(confirmationProjectId).then(confirmation=>{
      if(live)setWorkspace(current=>current?.project_id===confirmationProjectId ? {...current,confirmation} : current);
    }).catch(()=>{});
    return ()=>{live=false;};
  },[api,confirmationProjectId]);
  const productionDelivery=allowProduction && familyAppEntry && deliveryAllowed;
  const canOpenDelivery=Boolean(renderDelivery && (productionDelivery || (!allowProduction && workspace?.role==='subject')));
  const deliveryUserId=session?.user?.id, deliveryProjectId=workspace?.project_id;
  const scopedDelivery=bookDelivery?.userId===deliveryUserId && bookDelivery?.projectId===deliveryProjectId
    ? bookDelivery : null;
  useEffect(()=>{
    if(!productionDelivery || !deliveryUserId || !deliveryProjectId)return;
    let live=true;
    setBookDelivery(null);
    loadBookDeliveryPreference(client,deliveryUserId,deliveryProjectId)
      .then(preference=>{if(live)setBookDelivery({userId:deliveryUserId,projectId:deliveryProjectId,preference});})
      .catch(()=>{if(live)setBookDelivery({userId:deliveryUserId,projectId:deliveryProjectId,error:true});});
    return ()=>{live=false;};
  },[client,productionDelivery,deliveryUserId,deliveryProjectId,deliveryAttempt]);
  useEffect(()=>{
    if(!productionDelivery || !deliveryUserId || !deliveryProjectId)return;
    const from=takeBookDeliveryReturn(sessionStorage,deliveryUserId,deliveryProjectId);
    if(from && takeLineNotificationReturn(sessionStorage)){
      setDeliveryReturn(from);
      setInstall(false);
      setScene('delivery');
    }
  },[productionDelivery,deliveryUserId,deliveryProjectId]);
  const openDelivery=from=>{setDeliveryReturn(from);setScene('delivery');};
  const needsRecordingConsent = workspace?.role === 'supporter' && !producer;
  const loadVideoStories=async()=>{
    if(!workspace?.project_id)return;
    const {data,error}=await client.from('video_stories').select('*')
      .eq('book_project_id',workspace.project_id).order('slot_order');
    if(error)throw error;
    setVideoStories(data||[]);
  };
  const openVideo=()=>run(async()=>{await loadVideoStories();setScene('video');});
  const guidePending=workspace?.role==='subject' && firstStoryGuideState(session?.user?.id,workspace.person_id)==='pending';
  const guideWelcome=Boolean(session && !inviteToken && workspace && !install && scene==='home' && !reviewMode && guidePending && !guideActive && firstStoryDestination(workspace).scene!=='home');
  const startGuidedQuestion=next=>{
    const destination=firstStoryDestination(next);
    if(destination.questionId)setQuestion(destination.questionId);
    setGuideActive(destination.scene!=='home');setMessage('');setIntent(false);setScene(destination.scene);
  };
  const openPendingChapterEnd=current=>{
    if(current.theme_navigation?.phase!=='complete')return false;
    const completed=familyJourney(current).pool.findLast(q=>q.available && bookChapter(q).order===Number(current.theme_navigation.order));
    if(!completed)return false;
    setQuestion(completed.id);
    setScene('chapterEnd');
    return true;
  };
  const goQuestion=()=>{
    setIntent(false);
    if(workspace.role==='supporter' && workspace.access?.paid && (!producer || workspace.production_mode!=='supporter')){setScene('delegation');return;}
    if(['purchase','startingConsent','mainConsent','inactive'].includes(journey.stage)){setScene(journey.stage);return;}
    if(producer && (!reviewMode || journey.mainComplete) && openPendingChapterEnd(workspace))return;
    if(reviewMode){setScene(journey.mainComplete?'journeyEnd':'book');return;}
    if(producer && workspace.theme_navigation && renderTheme){setScene('theme');return;}
    if (!journey.next || journey.next.answered) {
      const last=journey.pool.filter(q=>q.available && (q.answered || q.skipped)).at(-1);
      if(last){setQuestion(last.id);setScene('chapterEnd');}else setMessage('現在開ける問いがありません。');
      return;
    }
    setContinuation(null);setQuestion(journey.next.id);setScene('record');
  };
  const selectRecording=(id,answerId=null)=>{
    if(!workspace?.questions.some(q=>q.id===id && q.available))return;
    setQuestion(id);setContinuation(answerId);setScene('record');
  };
  const homeAction=action=>{
    if(action==='question')goQuestion();
    else if(action==='book' && !workspace.access?.paid)setScene('purchase');
    else setScene(action);
  };
  const showBookHeader = familyAppEntry && allowProduction && workspace?.project_id===selectedProjectId;
  const leaveForFamilyApp = () => {
    if(onOwnStory)onOwnStory();
    else {setWorkspace(null);setScene('home');}
  };
  const withSupporterContext = content => {
    if (!session || inviteToken || install || !workspace) return content;
    if (showBookHeader) return <SupporterContextFrame
      name={workspace.name} role={client.operator==='studio' ? 'studio' : workspace.role==='supporter' ? supportRole || 'helper' : 'subject'}
      compactQuestion={scene==='record'} guardNavigation
      returnDestination={scene==='home' ? '家族アプリ' : 'BOOKホーム'}
      confirmBeforeReturn bookExitConfirmation
      returnDisabled={busy}
      onReturn={scene==='home' ? leaveForFamilyApp : () => {
        setContinuation(null);
        setContentsStory(null);
        setStoryReturn('home');
        returnToProductionHome();
      }}>
      {content}
    </SupporterContextFrame>;
    if (workspace.role!=='supporter') return content;
    return <SupporterContextFrame returnDestination={returnDestination} name={workspace.name} role={supportRole}
      compactQuestion={scene==='record'} returnDisabled={scene==='record' || recording || busy || Boolean(blob)}
      onReturn={leaveForFamilyApp}>{content}</SupporterContextFrame>;
  };
  const home=Boolean(session && !inviteToken && workspace && scene==='home');
  const familySupporterSettings = familyAppEntry && workspace
    && scene === 'settings' && !install && !inviteToken;
  const returnToProductionHome = () => {
    setScene('home');
    setGuideActive(false);
    setPlayback(null);
    setStoryReturn('home');
  };
  const revisitingJourney=storyReturn==='journeyEnd';
  const recordingQuestion=workspace?.questions.find(q=>q.id===question && q.available);
  const bookNeighbors=recordingQuestion && adjacentBookQuestions(revisitingJourney ? journey.basic : workspace.questions,recordingQuestion,{acrossChapters:true});
  const openNeighbor=id=>{
    if(!id || actionLock.current)return;
    setQuestion(id);
    setContinuation(null);
    setContentsStory(null);
    setTogether(false);
  };
  const advanceRevisitedQuestion=()=>{
    if(bookNeighbors.next)openNeighbor(bookNeighbors.next.id);
    else returnFromContentsStory();
  };
  const firstJourneyQuestion=journey?.basic.find(q=>q.available);
  const openQuestions=()=>{
    setContentsTab('questions');
    setScene('questions');
  };
  if(session && !inviteToken && !install && scene==='journeyEnd' && reviewMode && journey.mainComplete) {
    return withSupporterContext(<BookJourneyEnd
      onBook={()=>setScene('book')}
      onQuestions={openQuestions}
      onHome={returnToProductionHome}
      onRestart={firstJourneyQuestion ? ()=>{
        setStoryReturn('journeyEnd');
        openNeighbor(firstJourneyQuestion.id);
        setScene('record');
      } : undefined}
    />);
  }
  const advanceRecording=async(savedWorkspace)=>{
    const actor=identity.current;
    const refreshed=savedWorkspace || await api.workspace(workspace.project_id);
    if(identity.current!==actor)return;
    setWorkspace(refreshed);setContinuation(null);
    const next=familyJourney(refreshed);
    if(next.stage==='inactive'){setScene('inactive');return;}
    const isVersionedExtra = curriculumQuestion(recordingQuestion)?.kind === 'extra';
    const following = isVersionedExtra ? (refreshed.extra_question_ids || [])
      .map(id => next.pool.find(q => q.id === id && q.available && !q.answered && !q.skipped))
      .find(Boolean) : nextInChapter(next.pool,recordingQuestion);
    if(!following){setScene('chapterEnd');return;}
    setQuestion(following.id);setTogether(false);setScene('record');
  };
  const versioned = workspace?.curriculum_version === BOOK_CURRICULUM_VERSION;
  const canRequestFromHome = Boolean(producer && !client.operator && workspace?.access?.paid && journey?.stage !== 'inactive');
  if (session && !inviteToken && !install && scene === 'storyRequest' && canRequestFromHome) {
    return withSupporterContext(<main className="app-container app-container--book-light">
      <StoryRequestComposer client={client} bookProjectId={workspace.project_id} delegated={workspace.role === 'supporter'}
        questions={storyRequestWorkspaceQuestions(workspace.questions)}
        onBack={returnToProductionHome} backLabel="BOOK制作ホームに戻る"/>
    </main>);
  }
  const transitionChapter = versioned && workspace.theme_navigation?.phase === 'complete'
    ? workspace.questions.find(q => q.theme_code === workspace.theme_navigation.code && curriculumQuestion(q)?.kind === 'basic')
    : null;
  const chapterLast=transitionChapter || workspace?.questions.find(q=>q.id===question);
  if(scene==='chapterEnd' && session && workspace && chapterLast) {
    const destination=journey.pool.find(q=>q.available && !q.answered && !q.skipped && bookChapter(q).code!==bookChapter(chapterLast).code);
    const hasBoundary=Boolean(workspace.theme_navigation || ['starting','mainConsent','purchase'].includes(journey.stage));
    return withSupporterContext(<main className="app-container app-container--book-light"><BookChapterEnd client={client} current={chapterLast}
      projectId={workspace.project_id} questions={workspace.questions}
      canRequest={producer} delegated={workspace.role === 'supporter'} error={message} onHome={returnToProductionHome}
      onFree={producer ? ()=>{setContentsTab('questions');setScene('questions');} : undefined}
      onOpenExtra={producer ? async id=>{
        const fresh=await api.workspace(workspace.project_id);
        if(identity.current!==session.user.id || !fresh.questions.some(q=>q.id===id && q.available))throw Error('Question unavailable');
        setWorkspace(fresh);setContinuation(null);setQuestion(id);setScene('record');
      } : undefined}
      onBack={()=>{setContinuation(null);setScene('record');}}
      continueLabel={destination || hasBoundary ? '次へ進む' : '制作ホームへ'}
      onContinue={()=>run(async()=>{
        if(journey.stage==='purchase'){setScene('purchase');return;}
        if(workspace.theme_navigation?.phase==='complete'){
          const final=workspace.theme_navigation.order>=(versioned ? BOOK_MAIN_THEMES.length : 9);
          await api.themeNavigate(workspace.project_id,workspace.theme_navigation,final?'finish':'next');
          const fresh=await open(workspace.project_id);
          if(!fresh)return;
          setScene(final ? (familyJourney(fresh).mainComplete && renderBook ? 'journeyEnd' : 'home') : 'theme');return;
        }
        if(destination){setQuestion(destination.id);setScene('record');return;}
        if(journey.stage==='starting' && producer){await api.finishChapter(workspace.project_id);await open(workspace.project_id);setScene('mainConsent');return;}
        if(journey.stage==='mainConsent' || workspace.theme_navigation){setScene(journey.stage==='mainConsent'?'mainConsent':'theme');return;}
        if(journey.mainComplete && reviewMode){setScene('journeyEnd');return;}
        returnToProductionHome();
      })}/></main>);
  }
  if(session && !inviteToken && !install && scene==='record' && recordingQuestion && renderRecording) return withSupporterContext(renderRecording({
      key:`${session.user.id}:${workspace.project_id}:${question}:${continuation || 'new'}`,client,api,workspace,userId:session.user.id,
      question:recordingQuestion,continuation,reviewAnswerId:contentsStory,
      savedFinishLabel:storyReturn==='questions' ? bookContentsReturnLabels[contentsTab]
        : revisitingJourney && !bookNeighbors.next ? '語りの旅の案内へ戻る' : undefined,
      voiceSaveLabel:storyReturn==='home' || revisitingJourney ? '保存・次へ' : '保存・戻る',
      onRefresh:async()=>{const actor=identity.current;const fresh=await api.workspace(workspace.project_id);if(identity.current===actor)setWorkspace(fresh);},
      confirmVoiceStart:needsRecordingConsent
        ? () => window.confirm('ご本人と一緒にいて、録音の同意を確認しましたか？') : undefined,
      onSaved:async(_answerId,{advance})=>{
        const userId=identity.current;
        const refreshed=await api.workspace(workspace.project_id);
        if(identity.current!==userId)return;
        setWorkspace(refreshed);
        if(workspace.role==='subject')finishFirstStoryGuide(session.user.id,workspace.person_id);
        setGuideActive(false);refreshGuide(n=>n+1);
        setContinuation(null);
        if(advance){
          if(revisitingJourney)advanceRevisitedQuestion();
          else if(storyReturn==='home') await advanceRecording(refreshed);
          else returnFromContentsStory();
          return true;
        }
      },
      onBack:()=>run(async()=>{
        if(storyReturn!=='home'){returnFromContentsStory();return;}
        await open(workspace.project_id);setScene('home');
      }),
      questionNavigation:(storyReturn==='home' || revisitingJourney) && !continuation ? {
        disabled:busy,
        onPrevious:bookNeighbors.previous && (()=>openNeighbor(bookNeighbors.previous.id)),
        onNext:bookNeighbors.next && (()=>openNeighbor(bookNeighbors.next.id)),
      } : null,
      onStories:()=>run(async()=>{await open(workspace.project_id);setScene('stories');}),
      onNext:revisitingJourney ? advanceRevisitedQuestion : storyReturn==='home' ? advanceRecording : returnFromContentsStory,
    }));
  if(session && !inviteToken && !install && producer && ['theme','mainConsent'].includes(scene) && renderTheme) return withSupporterContext(renderTheme({workspace,api,
    notificationLabel:productionDelivery ? undefined : allowProduction ? '' : 'TESTでは通知を送りません',
    deliveryPreference:scopedDelivery?.preference,deliveryEmailAvailable:Boolean(session.user.email),
    deliveryStatus:productionDelivery && !scopedDelivery ? 'loading' : scopedDelivery?.error ? 'error' : undefined,
    onDeliverySettings:canOpenDelivery ? fresh=>{
      if(identity.current!==session.user.id)return;
      setWorkspace(fresh);openDelivery('theme');
    } : undefined,
    onNavigate:async(fresh,destination)=>{
      if(identity.current!==session.user.id)return;
      setWorkspace(fresh);setContinuation(null);
      if(destination==='question' || destination==='stories'){
        const nextJourney=familyJourney(fresh);
        if(nextJourney.mainComplete && renderBook){
          if(destination==='question' && openPendingChapterEnd(fresh))return;
          setScene('journeyEnd');return;
        }
        if(renderBook && familyBookReviewMode(fresh,nextJourney)){setScene('book');return;}
        if(destination==='question'){
          if(nextJourney.next){
            setTogether(false);setQuestion(nextJourney.next.id);setScene('record');
          } else {
            setScene('home');
            setMessage('今開ける問いを確認できませんでした。質問と収録内容から確認できます。');
          }
          return;
        }
      }
      setScene(destination);
    },
  }));
  if(session && workspace && !inviteToken && !install && canOpenDelivery && scene==='delivery') return renderDelivery({
    workspace,client,session,production:productionDelivery,delivery:scopedDelivery,
    onRetry:()=>retryDelivery(n=>n+1),
    onPreferenceSaved:preference=>setBookDelivery({userId:deliveryUserId,projectId:deliveryProjectId,preference}),
    onBeforeLineOauth:()=>rememberBookDeliveryReturn(sessionStorage,deliveryUserId,deliveryProjectId,deliveryReturn),
    onBack:()=>{setScene(deliveryReturn);},
  });
  if(session && workspace && scene==='questions') return withSupporterContext(<BookContents initialTab={contentsTab} client={client} projectId={workspace.project_id} questions={workspace.questions} visibleAnswers={workspace.answers}
          canPrepare={producer} onRefresh={async()=>{const fresh=await api.workspace(workspace.project_id);setWorkspace(fresh);}}
          onAnswer={producer || needsRecordingConsent ? q=>{setStoryReturn('questions');setContentsTab('questions');selectRecording(q.id);}:null}
          onStory={producer ? a=>openContentsStory(a.id):null} onPhoto={producer?()=>setScene('photo'):undefined} onVideo={producer?openVideo:undefined}
          onBack={()=>setScene('home')}/>);
  if(session && producer && scene==='book' && renderBook) return withSupporterContext(renderBook({workspace,session,onOpenStories:id=>openContentsStory(id,'book'),onBack:()=>setScene('home')}));
  if(session && producer && workspace && !inviteToken && !install && scene==='video') return withSupporterContext(
    <VideoStoryFlow open user={session.user}
      foundation={{project:{id:workspace.project_id,subject_person_id:workspace.person_id},person:{id:workspace.person_id}}}
      answers={(workspace.answers||[]).map(answer=>({
        ...answer,
        sequence_order:workspace.questions?.find(item=>item.id===answer.question_id)?.sequence_order
      }))}
      questionSet={(workspace.questions||[]).map(item=>({...item,question_text:item.text}))}
      stories={videoStories} supabaseClient={client}
      onReload={loadVideoStories} onClose={()=>setScene('home')}/>);
  if(session && !inviteToken && !install && workspace?.role==='supporter' && !producer && scene==='stories' && renderSharedStories) return withSupporterContext(renderSharedStories({workspace,api,onBack:()=>setScene('home')}));
  if(session && !inviteToken && !install && producer && scene==='stories' && renderSubjectStories) return withSupporterContext(renderSubjectStories({workspace,api,client,session,initialAnswerId:contentsStory,
    onBack:()=>run(async()=>{await open(workspace.project_id);setScene(storyReturn);setContentsStory(null);setStoryReturn('home');}),onNext:goQuestion,
    onSaved:async()=>{const next=await api.workspace(workspace.project_id);if(identity.current===session.user.id)setWorkspace(next);},
  }));
  if(session && !inviteToken && !install && workspace?.role==='supporter' && !producer && scene==='photo' && renderSupporterPhoto) return withSupporterContext(renderSupporterPhoto({workspace,api,session,onBack:()=>run(async()=>{setScene('home');await open(workspace.project_id);})}));
  if(session && !inviteToken && !install && canManagePrivacy && scene==='privacy' && renderPrivacy) return withSupporterContext(renderPrivacy({workspace,api,session,onBack:()=>run(async()=>{await open(workspace.project_id);setScene('settings');})}));
  if(session && !inviteToken && !install && producer && scene==='startingConsent' && renderStarting) return withSupporterContext(renderStarting({workspace,api,onReady:async(next,questionId)=>{
    if(identity.current!==session.user.id)return;
    setWorkspace(next);setQuestion(questionId);setContinuation(null);
    setTogether(false);setScene('record');
  }}));
  if(session && !inviteToken && !install && producer && scene==='photo' && renderSubjectPhoto) return withSupporterContext(renderSubjectPhoto({workspace,api,client,session,
    onSaved:async()=>{const next=await api.workspace(workspace.project_id);if(identity.current===session.user.id)setWorkspace(next);},
    onBack:()=>run(async()=>{await open(workspace.project_id);setScene('home');}),
    onStories:()=>run(async()=>{await open(workspace.project_id);setScene('stories');}),
  }));
  if (install && session && workspace) return <HomeInstall userId={session.user.id} name={workspace.name}
    message={message} onDone={()=>{setInstall(false);setScene('home');}}/>;
  if (guideWelcome) return withSupporterContext(<FirstStoryGuide name={workspace.name} message={message}
    busy={busy} onStart={()=>startGuidedQuestion(workspace)} onHome={()=>{
      finishFirstStoryGuide(session.user.id,workspace.person_id,'dismissed');
      refreshGuide(n=>n+1);
    }}/>);
  if (session === undefined) return <BookLoading/>;
  const sharedAccountHome=Boolean(session && !inviteToken && !install && !workspace && scene==='home' && onOwnStory);
  if(sharedAccountHome && (busy || loadedFor.current!==session.user.id)) return <BookLoading/>;
  if(sharedAccountHome) return <main className="fp-section">
    <h1>家族アプリ</h1><a className="fp-primary" href="/app">家族アプリを開く</a>
  </main>;
  const invitationLinks = workspace?.role==='supporter' && workspace.can_invite && !client.operator && <>
    <a href={familyInvitationEntry({projectId:workspace.project_id,kind:'self'})}>本人を招待</a>
    <a href={familyInvitationEntry({projectId:workspace.project_id,kind:'collaborator'})}>共同制作に招待</a>
  </>;
  if (familySupporterSettings) return withSupporterContext(<main className="book-delivery-page book-production-settings">
    <button type="button" className="book-delivery-back" onClick={returnToProductionHome}>‹ 戻る</button>
    <h1>設定</h1>
    <div className="book-production-settings-list">
      {canOpenDelivery && <button type="button" onClick={()=>openDelivery('settings')}>質問の配信設定 <span aria-hidden="true">›</span></button>}
      {!client.operator && <BookParticipantEntry client={client} projectId={workspace.project_id}/>}{invitationLinks}
      {!client.operator && canProduce(workspace) && interviewAddonHref(workspace.project_id) &&
        <a href={interviewAddonHref(workspace.project_id)}>聞き取り制作サポートを追加する <span aria-hidden="true">›</span></a>}
      {canManagePrivacy && <button type="button" onClick={()=>setScene('privacy')}>語りごとの非公開設定 <span aria-hidden="true">›</span></button>}
      <button type="button" onClick={()=>setInstall(true)}>ホーム画面への追加方法 <span aria-hidden="true">›</span></button>
      {!client.operator && <button type="button" disabled={busy} onClick={()=>run(async()=>{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;})}>この端末からログアウト</button>}
    </div>
    {message && <p role="status">{message}</p>}
  </main>);
  return withSupporterContext(<main className={`family-test${home?' family-home':''}`}>
    {familySupporterSettings && <button type="button" className="entry-back family-settings-back"
      disabled={recording || busy || Boolean(blob)} onClick={returnToProductionHome}>← 戻る</button>}
    {!home && <h1>{workspace ? `${workspace.name}さんの物語` : 'たて糸♾️よこ糸'}</h1>}
    <p role="status" aria-live="polite">{message}</p>
    {session && workspace && !inviteToken && !home && scene!=='firstSaved' && !familySupporterSettings && <button className="secondary" disabled={recording || busy || Boolean(blob)} onClick={returnToProductionHome}>ホームへ</button>}
    {session && workspace?.role==='subject' && scene==='firstSaved' && <section className="first-story-guide" aria-labelledby="first-saved-title">
      <h2 id="first-saved-title">語りが残りました。</h2>
      <p>次からは、ホームの「次の問いへ」から<br/>続けられます。</p>
      <button onClick={()=>setScene('home')}>ホームへ</button>
    </section>}
    {home && <ApprovedHome {...approvedHomeData}
      productionConfirmation={reviewMode}
      onReviewContents={()=>{setContentsTab('stories');setScene('questions');}}
      onAddFromQuestions={openQuestions}
      onOpenStoryRequest={canRequestFromHome ? () => setScene('storyRequest') : undefined}
      onOpenJourneyEnd={reviewMode && journey.mainComplete ? goQuestion : undefined}
      hasFamilyHeader={showBookHeader}
      returnToFamilyHref={workspace.role==='subject' ? returnHref || '/app' : undefined}
      supportedActions={workspace.role==='supporter'?{record:producer,photo:producer,video:producer,questionList:true,stories:true,book:producer}:null}
      onStartTalking={goQuestion}
      onStartPhotoStory={()=>setScene('photo')}
      onStartVideoStory={openVideo}
      onOpenQuestionLibrary={()=>{setContentsTab('questions');setScene('questions');}}
      onOpenStoryPages={()=>setScene('stories')}
      onOpenBookBuilder={()=>setScene(workspace.access?.paid?'book':'purchase')}
      onOpenSettings={()=>setScene('settings')}
    />}
    {!session && !entry && (inviteToken ? <section>
      <h2>あなたの物語を、<br/>このスマホでも。</h2>
      <button onClick={()=>setEntry('subject')}>このスマホで続ける</button>
      <button className="entry-back" onClick={()=>{sessionStorage.removeItem('family-connect-pending');setInviteToken('');setMessage('');}}>別の入口へ</button>
    </section> : <section className="family-entry" aria-label="使い方を選ぶ">
      <button className="entry-card" onClick={()=>setEntry('subject')}><span>ご自身の物語を語る</span><span aria-hidden="true">〉</span><small>初めての方も、続きからの方も</small></button>
      <button className="entry-card" onClick={()=>setEntry('supporter')}><span>ご家族の物語を支える</span><span aria-hidden="true">〉</span><small>進捗を見る・写真を添える</small></button>
    </section>)}
    {!session && entry==='supporter' && <section>
      <h2>お手伝いする方のログイン</h2>
      <p>ご自身のメールアドレスで入ります。</p>
      <button onClick={()=>onOwnStory?onOwnStory():location.assign('/?app=1')}>メールでログインへ</button>
      <button className="entry-back" onClick={()=>setEntry('')}>戻る</button>
    </section>}
    {!session && entry==='subject' && <section>
      <h2>ご本人のスマホで続ける</h2>
      <label>語るご本人の携帯電話番号<input type="tel" autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)} disabled={sent || busy}/></label>
      {!sent ? <button disabled={busy || retryAfter>0} onClick={()=>run(async()=>{
        const normalized = japaneseMobile(phone);
        const {error}=await client.auth.signInWithOtp({phone:normalized,options:{shouldCreateUser:Boolean(inviteToken)}});
        if(error) throw error; cooldown.current=Date.now()+60000; setRetryAfter(60); setPhone(normalized); setSent(true);
        setMessage('SMSを送信しました。最後に届いた6桁の番号を入力してください。');
      },true)}>{busy?'SMSを送信しています…':retryAfter>0?`あと${retryAfter}秒でSMSを送れます`:'SMSで確認番号を受け取る'}</button> : <>
        <label>SMSに届いた6桁の番号<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/></label>
        <button disabled={busy || code.length!==6} onClick={()=>run(async()=>{
          const token=code; setCode('');
          const {error}=await client.auth.verifyOtp({phone,token,type:'sms'}); if(error) throw error;
        },true)}>{busy?'確認しています…':'確認する'}</button>
        <button className="secondary" disabled={busy} onClick={()=>{setSent(false);setCode('');}}>電話番号を確認する</button>
      </>}
      <p className="family-note">ご家族が隣で操作を手伝っても大丈夫です。</p>
      {!inviteToken && !sent && <>
        <a className="entry-back" href="/?app=1&entry=trial">初めての方は、無料3問から</a>
        <button className="entry-back" onClick={()=>onOwnStory?onOwnStory():location.assign('/?app=1')}>メールで登録済みの方</button>
      </>}
      <button className="entry-back" disabled={busy} onClick={()=>{setEntry('');setCode('');setMessage('');}}>戻る</button>
    </section>}
    {session && inviteToken && <section>
      <h2>このスマホにつなぐ</h2>
      <p>制作サポーターは、家族への共有設定にかかわらず、語り・音声・写真を確認して本づくりを手伝えます。このスマホをつないでも、同じ物語と制作サポーターの関係を引き継ぎます。</p>
      <label className="check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>私本人の物語として、このスマホで続けます</label>
      <button disabled={busy || !consent} onClick={()=>run(connect)}>このスマホで続ける</button>
      <button className="secondary" disabled={busy} onClick={()=>run(async()=>{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;})}>同じ携帯番号でSMS確認をする</button>
    </section>}
    {session && !inviteToken && !install && <>
      {!familyAppEntry && (!workspace || scene==='switch' || scene==='settings') && <>
      <nav aria-label="物語を切り替える">
        {onOwnStory && !familySupporterSettings && <button className="secondary" onClick={onOwnStory}>わたしの物語</button>}
        {list.map(item=><button key={item.project_id} className="secondary" disabled={busy || recording} onClick={()=>run(async()=>{await open(item.project_id);setScene('home');})}>{item.role==='supporter'?'支えている物語：':''}{item.name}</button>)}
      </nav>
      {onOwnStory && <details><summary>ご家族の物語を始める</summary>
        <label>語る方のお名前<input value={subjectName} maxLength={80} onChange={e=>setSubjectName(e.target.value)}/></label>
        <p>制作サポーターとして、すべての語り・音声・写真を見て、編集・家族への共有設定・本の仕上げをお手伝いします。ご本人のスマホは必須ではありません。</p>
        <label className="check"><input type="checkbox" checked={createConsent} onChange={e=>setCreateConsent(e.target.checked)}/>録音を含む記録とBOOK制作をおまかせで進めることを、ご本人に確認しました</label>
        <button disabled={busy || !createConsent || !subjectName.trim()} onClick={()=>run(async()=>{
          const p=await api.create(subjectName.trim(),true,creationKey.current);
          await api.confirmProduction(p,session.user.id,true);await reload(p);creationKey.current=crypto.randomUUID();setScene('home');
        })}>一緒に始める</button>
      </details>}
      </>}
      {!workspace && <p>{busy?'物語を開いています…':'接続済みの物語がありません。ご家族から届いた接続リンクを開いてください。'}
        {familyAppEntry && !busy && <a href={returnHref || "/app"}>家族アプリへ</a>}</p>}
      {workspace && <>
        {scene==='delegation' && <section><h2>サポーターにおまかせする</h2>
          <p>{workspace.name}さんのすべての語り・音声・写真を確認し、文章編集、共有設定、本への収録、仕上げ・注文をお手伝いします。一般の家族への共有とは別の制作アクセスです。</p>
          <p>ご本人のスマホなしでも進められます。あとから同じ物語にご本人のスマホをつなげられます。</p>
          <label className="check"><input type="checkbox" checked={intent} onChange={e=>setIntent(e.target.checked)}/>録音を含むこの範囲の制作をおまかせで進めることを、ご本人に確認しました</label>
          <button disabled={busy || !intent} onClick={()=>run(async()=>{await api.confirmProduction(workspace.project_id,session.user.id,true);await open(workspace.project_id);setScene('home');})}>確認して進める</button>
        </section>}

        {scene==='inactive' && <section><h2>ご利用状況</h2><p>現在、新しい語りの保存は停止しています。設定からご利用状況を確認してください。</p><button onClick={()=>setScene('settings')}>設定へ</button></section>}
        {scene==='purchase' && <section><h2>物語の続きを残す</h2><p>無料で残した語りも、そのまま一冊へ。</p><p>49,800円（税込）</p><p className="family-note">制作期間はご本人が「はじまりの章」を始めてから1年間です。</p>
          {workspace.role==='supporter' ? <button disabled={busy} onClick={()=>run(async()=>{const {data,error}=await client.functions.invoke('create-checkout-session',{body:{orderType:'self',projectId:workspace.project_id,returnContext:'family',expectedPolicyVersion:'2.0',expectedAmount:49800}});if(error || data?.success===false)throw error||Error('checkout');if(data?.checkoutUrl){const url=new URL(data.checkoutUrl);if(url.protocol!=='https:' || url.hostname!=='checkout.stripe.com')throw Error('checkout');location.assign(url.href);}else{await open(workspace.project_id);setScene('home');}})}>TESTの購入画面へ</button> : <p>ご家族の画面から、この物語の続きを購入できます。</p>}
        </section>}
        {['startingConsent','mainConsent'].includes(scene) && <section>
          <h2>{scene==='startingConsent'?'はじまりの章':versioned ? '6つのテーマへ' : '9つのテーマへ'}</h2>
          {!producer ? <button onClick={()=>{setIntent(false);setScene('delegation');}}>制作の進め方を確認する</button> : <>
            <p>{scene==='startingConsent'?'制作期間の1年間が、ここから始まります。':'語りたい問いから、あなたのペースで進められます。'}</p>
            <label className="check"><input type="checkbox" checked={intent} onChange={e=>setIntent(e.target.checked)}/>内容を確認し、私の意思で始めます</label>
            <button disabled={busy || !intent} onClick={()=>run(async()=>{await (scene==='startingConsent'?api.startChapter(workspace.project_id):api.startMain(workspace.project_id));const next=await open(workspace.project_id);if(next && guideActive && guidePending)startGuidedQuestion(next);else setScene('home');})}>私の物語を始める</button>
          </>}
        </section>}
        {scene==='record' && renderRecording && <p role="alert">問いを開けませんでした。ホームからもう一度お試しください。</p>}
        {scene==='record' && !renderRecording && <>
        {playback?.kind==='photo' && <img src={playback.url} alt="思い出の写真"/>}
        <h2>{workspace.questions.find(q=>q.id===question)?.text}</h2>
        <details><summary>ほかの問いを選ぶ</summary>
        <label>問い<select value={question} disabled={recording || Boolean(blob)} onChange={e=>setQuestion(e.target.value)}>{workspace.questions.map(q=><option key={q.id} value={q.id} disabled={!q.available}>{q.text}{!q.available?'（続きの利用開始後）':''}</option>)}</select></label>
        </details>
        {needsRecordingConsent && <label className="check"><input type="checkbox" checked={together} onChange={e=>setTogether(e.target.checked)} disabled={recording}/>ご本人と一緒にいて、録音の同意を確認しました</label>}
        {guideActive && guidePending && !recording && !blob && <p className="first-record-help">マイクを押してから、お話しください。</p>}
        {recording ? <><p role="timer">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</p><button onClick={()=>recorder.current?.stop()}>録音を終える</button></> : <button disabled={busy || !question || Boolean(blob) || (needsRecordingConsent && !together)} onClick={()=>run(startRecording)}>マイクを押して話す</button>}
        {fixtureUpload && <label className="file">検証用音声を選ぶ（録音の代用）<input type="file" accept="audio/mp4,audio/webm,audio/aac,.m4a" disabled={busy || recording || !question || (needsRecordingConsent && !together)} onChange={e=>{
          const file=e.target.files[0];e.target.value='';
          if(file){setBlob(file);uploaded.current=null;setMessage('検証用音声を選びました。保存ボタンを押すまでは送信されません。');}
        }}/></label>}
        {blob && <section><p>録音できました。</p><details><summary>言葉を添える（任意）</summary><textarea aria-label="言葉を添える" value={text} onChange={e=>setText(e.target.value)}/></details><button disabled={busy} onClick={()=>run(save)}>保存する</button><button className="secondary" disabled={busy} onClick={()=>{setBlob(null);uploaded.current=null;}}>録り直す</button></section>}
        </>}
        {scene==='photo' && <>
        <h2>{workspace.role==='subject'?'写真から、記憶を辿る':'写真を添える'}</h2>
        <label className="file">写真を添える<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{const file=e.target.files[0];e.target.value='';if(file)run(async()=>{const u=await api.reserve(workspace.project_id,file,'photo');await api.commitPhoto(u);await open(workspace.project_id);setMessage('写真を届けました。');});}}/></label>
        {workspace.photos.map(photo=><button className="secondary" key={photo.id} onClick={()=>run(async()=>setPlayback({kind:'photo',url:await api.mediaUrl('photo',photo.path)}))}>写真を見る</button>)}
        {playback?.kind==='photo' && <><img src={playback.url} alt="思い出の写真"/><button onClick={goQuestion}>この写真を見ながら語る</button></>}
        </>}
        {scene==='stories' && <>
        <h2>{workspace.role==='subject'?'わたしの語り':'共有された語り'}</h2>
        {!workspace.answers.length && <p>まだ語りがありません。</p>}
        {workspace.answers.map(a=><article key={a.id}>
          <p>{a.text || '声の記録'}</p>
          {workspace.role==='subject' && <button className="secondary" disabled={busy} onClick={()=>run(async()=>{await api.share(a.id,a.private);await open(workspace.project_id);})}>{a.private?'自分だけ → 家族へ共有する':'共有中 → 自分だけにする'}</button>}
          {a.media.filter(m=>m.kind==='audio').map(m=><button className="secondary" key={m.path} onClick={()=>run(async()=>setPlayback({kind:'audio',url:await api.mediaUrl('audio',m.path)}))}>声を聴く</button>)}
          <button className="secondary" disabled={recording || Boolean(blob)} onClick={()=>selectRecording(a.question_id,a.id)}>続きを語る</button>
        </article>)}
        {playback?.kind==='audio' && <audio src={playback.url} controls autoPlay/>}
        </>}
        {scene==='device' && workspace.role==='supporter' && <section><h2>ご本人のスマホ {workspace.connected?'接続済み':''}</h2>{!workspace.connected && <>
          <label>ご本人の携帯電話番号<input type="tel" value={phone} onChange={e=>setPhone(e.target.value)}/></label>
          <button disabled={busy} onClick={()=>run(async()=>{const invite=await api.issue(workspace.project_id,phone);setInviteUrl(familyInvitationUrl(location.origin,invite.token));})}>接続リンクを用意する</button>
          {inviteUrl && <><a href={`https://line.me/R/share?text=${encodeURIComponent('たて糸♾️よこ糸の続きを、このスマホで語れます。\n'+inviteUrl)}`} target="_blank" rel="noreferrer">LINEで送る</a><button className="secondary" onClick={()=>run(()=>navigator.clipboard.writeText(inviteUrl))}>リンクをコピー</button></>}
        </>}{workspace.connected && <>
          <a href={`https://line.me/R/share?text=${encodeURIComponent('たて糸♾️よこ糸の続きを、こちらから開けます。\n'+location.origin+'/?app=1&family=1')}`} target="_blank" rel="noreferrer">いつもの入口をLINEで送る</a>
          <button className="secondary" onClick={()=>run(()=>navigator.clipboard.writeText(location.origin+'/?app=1&family=1'))}>入口のリンクをコピー</button>
        </>}</section>}
        {scene==='family' && workspace.role==='subject' && <section><h2>家族とのつながり</h2><label className="check"><input type="checkbox" checked={workspace.progress_enabled} onChange={e=>run(async()=>{await api.progress(workspace.project_id,e.target.checked);await open(workspace.project_id);})}/>見守り中の支援者に件数と最後に保存した日を伝える</label><p>制作を任せたサポーターは、この設定にかかわらず制作中の語り・素材を確認できます。一般の家族への内容共有は別に設定します。</p></section>}
        {scene==='settings' && <section><h2>設定</h2><BookParticipantEntry client={client} projectId={workspace.project_id}/>{invitationLinks}{canManagePrivacy && <button className="secondary" onClick={()=>setScene('privacy')}>語りごとの非公開設定</button>}{workspace.role==='subject' && renderDelivery && <button className="secondary" onClick={()=>{setDeliveryReturn('settings');setScene('delivery');}}>問いの届け方</button>}<button className="secondary" onClick={()=>setInstall(true)}>ホーム画面への追加方法</button><button className="secondary" disabled={busy} onClick={()=>run(async()=>{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;})}>この端末からログアウト</button></section>}
        {home && producer && journey.stage==='starting' && journey.starting.filter(q=>q.group!=='starting_motivation' && q.answered).length>=3 && <button disabled={busy} onClick={()=>run(async()=>{await api.finishChapter(workspace.project_id);await open(workspace.project_id);setScene('mainConsent');})}>はじまりの章を終える</button>}
      </>}
    </>}
  </main>);
}
