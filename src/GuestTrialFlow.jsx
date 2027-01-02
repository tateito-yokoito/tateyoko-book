import { prepareStorySharing, soloGroupHint } from './lib/prepareStorySharing.js';
import { BOOK_CURRICULUM_VERSION, BOOK_FREE_QUESTIONS, curriculumThemeForQuestion } from './lib/bookCurriculum.js';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PhotoCorrectionFlow, QuestionAnswerSurface, Scene1_MyPage, Scene_Recording, ensureUserFoundation, ensureUserQuestions, supabaseClient } from './App.jsx';
import { CHILDHOOD_TRIAL_QUESTIONS } from './lib/childhoodTrial.js';
import TrialCompletionExperience, { StoryCard } from './TrialCompletionExperience.jsx';
import FamilyRecordSharing from './FamilyRecordSharing.jsx';
import './family-record-shelf.css';
import ChildhoodTrialIntro from './ChildhoodTrialIntro.jsx';
import { AnswerBodyEditor, AnswerEntryChoices, AnswerPrivacyControl } from './AnswerInputUI.jsx';
import { AnswerPolishButton, AnswerTextCandidate, AnswerTextFields } from './AnswerTextShared.jsx';
import { STORY_PHOTO_LIMIT, storyPhotoLimitMessage } from './lib/storyPhotoLimit.js';
import './guest-trial-finished.css';
import './guest-trial-navigation.css';
import { guestCheckout, guestPurchaseStatus, claimGuestPurchase } from './lib/guestPurchaseApi.js';
import { hasLineIdentity, linkLineToCurrentAccount, startLineSignIn } from './lib/lineAuth.js';
import {
  guestTrialRequest, guestTrialStorageKey,
  ensureGuestTrialStorage, readGuestTrialSession, storeGuestTrialSession,
  guestTrialResumeUrl, guestTrialCanonicalUrl, takeGuestTrialResumeToken, guestTrialRingLoginUrl,
} from './lib/guestTrialApi.js';
import { clearGuestTrialDeviceDraft, listGuestTrialDeviceDrafts, saveGuestTrialDeviceDraft } from './lib/guestTrialDeviceDraft.js';
import { clearGuestTrialPending, guestTrialPurchaseUrl } from './lib/guestTrialClaim.js';
import GuestTrialResumeChoice from './GuestTrialResumeChoice.jsx';
import { familyPlaceStories } from './lib/familyPlaceData.js';
import { guestTrialBookStarted, saveGuestTrialToRing, selfTrialPeople } from './lib/guestTrialRing.js';

// The public entry remains on the established flow until the full purchase,
// recovery, and handoff gate passes. The API always follows this app's
// configured Supabase project; a production build must never call the test DB.
const TRIAL_API = supabaseClient.supabaseUrl.replace(/\/$/, '');
const developmentPreview = import.meta.env.DEV
  && import.meta.env.VITE_GUEST_TRIAL_PURCHASE_PREVIEW_ENABLED === 'true';
// The old pay-before-login proof of concept used the legacy product. Never
// expose it from the adopted pay-after-login route.
const purchasePreviewEnabled = false;
const giftToken = new URLSearchParams(window.location.search).get('gift_trial_token') || null;
const trialPersonId = new URLSearchParams(window.location.search).get('person') || null;
const fromRing = Boolean(trialPersonId && !giftToken
  && new URLSearchParams(window.location.search).get('from_ring') === '1');
const ringUrl = `/app?${new URLSearchParams({ person: trialPersonId || '', tab: 'ring' })}`;

async function requestAccountTrial(action) {
  const { data, error } = await supabaseClient.auth.getSession();
  if (error || !data?.session?.access_token) throw new Error('家族アプリにログインしてからお試しください。');
  return guestTrialRequest(TRIAL_API, action, { personId: trialPersonId, accessToken: data.session.access_token });
}

function retainRingSession(key, issued) {
  try { return storeGuestTrialSession(localStorage, key, issued); }
  catch { return { token: issued.sessionToken, expiresAt: issued.expiresAt }; }
}

const contextualSharing = import.meta.env.VITE_FAMILY_SHARING_ENABLED === 'true'
  || (import.meta.env.VITE_PUBLIC_TEST_MODE === 'true'
    && new URLSearchParams(window.location.search).get('family_record_sharing') === '1');
const trialQuestions = source => source.map((question, index) => ({
  ...question, content: question.content || question.question,
  chapter_label: curriculumThemeForQuestion(question)?.label || '幼い頃',
  question_id: question.id, onboarding_group: 'trial_experience',
  prompt_hint: Array.isArray(question.hint) ? question.hint.join('\n') : question.hint,
  theme_label: curriculumThemeForQuestion(question)?.label || '幼い頃', theme_order: 1,
  sequence_order: index + 1, chapterPosition: index + 1,
}));

const legacyQuestions = trialQuestions(CHILDHOOD_TRIAL_QUESTIONS);
const currentQuestions = trialQuestions(BOOK_FREE_QUESTIONS);
const questionsFor = version => version === BOOK_CURRICULUM_VERSION ? currentQuestions : legacyQuestions;
const useCurrentFreeTrial = import.meta.env.VITE_BOOK_CURRICULUM_ENABLED === 'true' &&
  !giftToken && !trialPersonId && !new URLSearchParams(window.location.search).has('save');

function GuestTrialPolishControls({ session, question, text, onUse, onSave, disabled,
  reviewMode = false, boxBody = false, onBlockedChange, children }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [candidate, setCandidate] = useState(null);
  const latestText = useRef(text);
  latestText.current = text;
  useEffect(() => {
    if (candidate && text.trim() !== candidate.original) setCandidate(null);
  }, [text, candidate]);
  useEffect(() => {
    if (reviewMode) onBlockedChange?.(busy || Boolean(candidate));
  }, [reviewMode, onBlockedChange, busy, candidate]);

  const polish = async () => {
    const source = text.trim();
    if (!source || busy) return;
    setBusy(true); setError('');
    try {
      const result = await guestTrialRequest(TRIAL_API, 'polish', {
        sessionToken: session.token, questionId: question.id,
        text: source, style: 'narrative',
      });
      if (latestText.current.trim() !== source) {
        setError('整形中に文章が変更されたため、古い候補は表示しませんでした。');
        return;
      }
      setCandidate({ original: source, text: result.candidate });
    } catch (cause) {
      setError(cause?.message || '文章を整えられませんでした。元の文章は残っています。');
    } finally { setBusy(false); }
  };

  return <div className={`${reviewMode ? '' : 'answer-text-fields-container'} space-y-3`}>
    {candidate ? <>
      {boxBody && <div className="book-answer-content"><div className="book-answer-copy">{candidate.original}</div></div>}
      <AnswerTextCandidate candidate={candidate} light
        onUse={() => { onUse(candidate.text); setCandidate(null); }}
        onDiscard={() => setCandidate(null)} />
    </> : <>
      {!reviewMode ? <AnswerTextFields boxBody={boxBody} value={text} onChange={onUse} busy={busy || disabled}
        status={text.trim() ? '入力中' : ''} onToggleStyles={polish}
        onSave={onSave} saveLabel="回答を確認する" /> : <>
      <AnswerPolishButton onClick={polish} disabled={busy || disabled}/>
      {children}
      </>}
    </>}
    {busy && <p role="status" className="text-sm text-white/60">文章を整えています…</p>}
    {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
  </div>;
}

export default function GuestTrialFlow() {
  const legacyHost = window.location.hostname === 'tateyoko-book.vercel.app';
  useEffect(() => {
    if (!legacyHost) return;
    (async () => {
      const storageKey = await guestTrialStorageKey(giftToken, trialPersonId);
      const saved = readGuestTrialSession(localStorage, storageKey);
      window.location.replace(guestTrialCanonicalUrl(window.location, saved));
    })();
  }, [legacyHost]);
  if (legacyHost) return <p>無料の3問を準備しています…</p>;
  return <GuestTrialExperience />;
}

function GuestTrialExperience() {
  const ringBootstrap = useRef(null);
  const [ringReview, setRingReview] = useState(false);
  const [key, setKey] = useState(null);
  const [session, setSession] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [index, setIndex] = useState(0);
  const [screen, setScreen] = useState('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pendingBlob, setPendingBlob] = useState(null);
  const [pendingAudioUrl, setPendingAudioUrl] = useState('');
  const [photos, setPhotos] = useState([]);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [photoLoading, setPhotoLoading] = useState(false);
  const pendingDeviceDraft = useRef(null);
  const [photoRecovery, setPhotoRecovery] = useState(null);
  const [photoRecoveryUrl, setPhotoRecoveryUrl] = useState('');
  const [deviceSaveFailed, setDeviceSaveFailed] = useState(false);
  const photoRetryInProgress = useRef(false);
  const [locked, setLocked] = useState(false);
  const [uploadDone, setUploadDone] = useState(false);
  const [canRetryTranscription, setCanRetryTranscription] = useState(true);
  const [transcript, setTranscript] = useState('');
  const [editing, setEditing] = useState(false);
  const [reviewBlocked, setReviewBlocked] = useState(false);
  const [quote, setQuote] = useState(null);
  const [familyName, setFamilyName] = useState('');
  const [givenName, setGivenName] = useState('');
  const [resumeUrl, setResumeUrl] = useState('');
  const [exitReturnScreen, setExitReturnScreen] = useState('choice');
  const discardDialogRef = useRef(null);
  const [shareStatus, setShareStatus] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [savePeople, setSavePeople] = useState([]);
  const [selectedSavePerson, setSelectedSavePerson] = useState(trialPersonId || '');
  const [sharingFailed,setSharingFailed]=useState(false);
  const [sharingAttempt,retrySharing]=useState(0);
  const [ringSharing,setRingSharing]=useState(null);
  const [ringSharingOpen,setRingSharingOpen]=useState(false);
  const [ringScopeDraft,setRingScopeDraft]=useState(null);
  useEffect(()=>{
    if (!contextualSharing || !selectedSavePerson || screen!=='choose_person') return;
    let active=true;
    setSharingFailed(false);
    setRingSharing(null);
    setRingScopeDraft(null);
    prepareStorySharing(supabaseClient,selectedSavePerson).then(({data,error})=>{
      if (!active) return;
      if (error || !data) setSharingFailed(true);
      else {
        setRingSharing({personId:selectedSavePerson,groups:data.groups,setupFailed:data.setupFailed});
        setRingScopeDraft({scope:data.scope,groupIds:data.group_ids});
        setRingSharingOpen(!data.configured || data.setupFailed);
      }
    }).catch(()=>{if(active) setSharingFailed(true);});
    return ()=>{active=false;};
  },[selectedSavePerson,screen,sharingAttempt]);

  const [confirmReplace, setConfirmReplace] = useState(false);
  const pendingSaveOpen = useRef(false);

  useEffect(() => {
    if (confirmDiscard) discardDialogRef.current?.showModal();
  }, [confirmDiscard]);

  const [questionVersion, setQuestionVersion] = useState(null);
  const questions = questionsFor(questionVersion || session?.questionVersion);
  const trialToken = session?.token;
  const currentQuestionId = questions[index].id;

  useEffect(() => {
    if (!photoRecovery?.blob) {
      setPhotoRecoveryUrl('');
      return;
    }
    const url = URL.createObjectURL(photoRecovery.blob);
    setPhotoRecoveryUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photoRecovery]);

  useEffect(() => {
    if (pendingAudioUrl) return () => URL.revokeObjectURL(pendingAudioUrl);
  }, [pendingAudioUrl]);

  async function keepDeviceDraft(fields) {
    const draft = { questionId: currentQuestionId, id: crypto.randomUUID(), ...fields };
    pendingDeviceDraft.current = draft;
    try {
      await saveGuestTrialDeviceDraft(session, draft);
      setDeviceSaveFailed(false);
    } catch {
      setDeviceSaveFailed(true);
    }
    return draft;
  }

  async function finishDeviceDraft(draft) {
    if (!draft) return;
    // An acknowledgement clears only the exact draft that was sent.
    await clearGuestTrialDeviceDraft(session, draft).catch(() => {});
    if (pendingDeviceDraft.current === draft) pendingDeviceDraft.current = null;
  }
  useEffect(() => {
    setPhotos([]);
    if (!trialToken || !['choice', 'review'].includes(screen)) {
      setPhotoLoading(false);
      return;
    }
    let active = true;
    setPhotoLoading(true);
    guestTrialRequest(TRIAL_API, 'photos', { sessionToken: trialToken, questionId: currentQuestionId })
      .then(result => { if (active) setPhotos(result.photos); })
      .catch(cause => { if (active) setError(cause.message); })
      .finally(() => { if (active) setPhotoLoading(false); });
    return () => { active = false; };
  }, [trialToken, currentQuestionId, screen]);

  useEffect(() => {
    const openResume = () => {
      if (new URLSearchParams(window.location.hash.slice(1)).has('resume')) window.location.reload();
    };
    window.addEventListener('hashchange', openResume);
    return () => window.removeEventListener('hashchange', openResume);
  }, []);

  useEffect(() => {
    if (screen !== 'finished' || !session || pendingSaveOpen.current
      || new URLSearchParams(window.location.search).get('save') !== '1') return;
    pendingSaveOpen.current = true;
    const url = new URL(window.location.href);
    url.searchParams.delete('save');
    window.history.replaceState(null,'',url);
    void prepareRingSave();
  }, [screen,session]);

  async function showPaidHandoff() {
    const { data: auth } = await supabaseClient.auth.getSession();
    if (auth?.session) {
      const { data: identity } = await supabaseClient.auth.getUser();
      if (hasLineIdentity(identity?.user)) {
        setScreen('identity_name');
        return;
      }
    }
    setScreen('paid');
  }

  const restoreDeviceDraft = useCallback(async (currentSession, version, rows, serverUnavailable = false) => {
    const questions = questionsFor(version);
    const drafts = await listGuestTrialDeviceDrafts(currentSession).catch(() => []);
    const draft = drafts.find(item => questions.some(question => question.id === item.questionId));
    if (draft) {
      const row = rows.find(answer => answer.question_id === draft.questionId);
      pendingDeviceDraft.current = draft;
      setQuestionVersion(version);
      setIndex(questions.findIndex(question => question.id === draft.questionId));
      setTranscript(draft.text ?? row?.transcript ?? '');
      setLocked(draft.locked ?? (row?.private_requested === true));
      setDeviceSaveFailed(false);
      setError('');
      if (draft.kind === 'photo') {
        setPhotoRecovery(draft);
        setScreen('photo_recovery');
        return 'photo_recovery';
      }
      if (draft.kind === 'audio' || draft.kind === 'edit') {
        const sent = Boolean(draft.uploaded && (serverUnavailable || row?.audio_path));
        setPendingBlob(draft.blob || null);
        setPendingAudioUrl(draft.blob ? URL.createObjectURL(draft.blob) : '');
        setUploadDone(sent);
        setCanRetryTranscription(!sent || (row?.transcription_retryable !== false
          && Number(row?.transcription_attempts || 0) < 3));
        setScreen('save_error');
        return 'save_error';
      }
      const destination = draft.kind === 'confirm' ? 'review' : 'write';
      setScreen(destination);
      return destination;
    }
    return null;
  }, []);

  const refresh = useCallback(async (currentSession, { state: loaded, offerResume = false } = {}) => {
    let state = loaded;
    if (!state) {
      try {
        state = await guestTrialRequest(TRIAL_API, 'status', { sessionToken: currentSession.token });
      } catch (cause) {
        if (!cause.status || cause.status >= 500) {
          const recovered = await restoreDeviceDraft(currentSession, currentSession.questionVersion, [], true);
          if (recovered) return recovered;
        }
        throw cause;
      }
    }
    setQuestionVersion(state.questionVersion);
    const questions = questionsFor(state.questionVersion);
    const rows = state.answers || [];
    setAnswers(rows);
    if (state.status === 'checkout_pending') {
      setScreen(new URLSearchParams(window.location.search).get('guest_trial_payment') === 'cancel'
        ? 'payment_cancelled' : 'payment_pending');
      return 'payment_pending';
    }
    if (state.status === 'paid_unclaimed') {
      await showPaidHandoff();
      return 'paid';
    }
    if (state.status === 'active') {
      const recovered = await restoreDeviceDraft(currentSession, state.questionVersion, rows);
      if (recovered) return recovered;
    }
    if (offerResume && (state.status === 'completed' || rows.length)) {
      setRingReview(state.status === 'completed');
      setScreen('ring_resume');
      return 'ring_resume';
    }
    if (state.status === 'completed') {
      setScreen('finished');
      return 'finished';
    } else {
      const next = questions.findIndex(question => !rows.some(row => row.question_id === question.id
        && row.transcription_state === 'complete'));
      setIndex(next < 0 ? 2 : next);
      const savedRow = next >= 0 ? rows.find(row => row.question_id === questions[next].id) : null;
      const savedAudio = Boolean(savedRow?.audio_path);
      setUploadDone(savedAudio);
      setCanRetryTranscription(savedRow?.transcription_retryable !== false
        && Number(savedRow?.transcription_attempts || 0) < 3);
      if (savedAudio) setError('声は保存されています。文字起こしをやり直すか、文章を入力してください。');
      setScreen(next < 0 ? 'review' : savedAudio ? 'save_error' : 'choice');
      if (next < 0) {
        const lastAnswer = rows.find(row => row.question_id === questions[2].id);
        setTranscript(lastAnswer?.transcript || '');
        setLocked(lastAnswer?.private_requested === true);
      }
      return next < 0 ? 'review' : savedAudio ? 'save_error' : 'choice';
    }
  }, [restoreDeviceDraft]);

  useEffect(() => {
    let live = true;
    (async () => {
      const nextKey = await guestTrialStorageKey(giftToken, trialPersonId);
      if (!live) return;
      setKey(nextKey);
      if (fromRing) {
        try {
          ringBootstrap.current ||= (async () => {
            const issued = await requestAccountTrial('account-resume');
            let saved = issued.sessionToken ? retainRingSession(nextKey, issued) : readGuestTrialSession(localStorage, nextKey);
            let state;
            if (saved) {
              try { state = await guestTrialRequest(TRIAL_API, 'status', { sessionToken: saved.token }); }
              catch (cause) { if (cause.status !== 401) throw cause; saved = null; }
            }
            if (!saved || (state.status === 'active' && !state.answers?.length)) {
              const stories = await familyPlaceStories(supabaseClient, trialPersonId, { trialLabels: true });
              if (stories.some(story => story.unlinked_trial && (story.body || story.transcript_raw || story.media_count)))
                return { savedStories: true };
            }
            if (saved) return { saved, state };
            const fresh = await requestAccountTrial('start');
            return { saved: retainRingSession(nextKey, fresh) };
          })();
          const result = await ringBootstrap.current;
          if (!live) return;
          if (result.savedStories) {
            setRingReview(true);
            setScreen('ring_resume');
            return;
          }
          setSession(result.saved);
          await refresh(result.saved, { state: result.state, offerResume: true });
        } catch (cause) {
          if (!live) return;
          setError(cause.message || '無料３問を確認できませんでした。');
          setScreen('ring_load_error');
        }
        return;
      }
      let saved = null;
      try {
        const resumeToken = takeGuestTrialResumeToken();
        if (resumeToken) {
          const state = await guestTrialRequest(TRIAL_API, 'status', { sessionToken: resumeToken });
          saved = storeGuestTrialSession(localStorage, nextKey, {
            sessionToken: resumeToken, expiresAt: state.expiresAt, questionVersion:state.questionVersion,
          });
        } else saved = readGuestTrialSession(localStorage, nextKey);
      }
      catch { setScreen('intro'); return; }
      if (!saved) { setScreen('intro'); return; }
      setSession(saved);
      try { await refresh(saved); }
      catch (cause) {
        if (!live) return;
        if (cause.status === 401) {
          // The guest-trial endpoint stops accepting a claimed ticket, but
          // the purchase status endpoint can still identify its handoff.
          try {
            const purchase = await guestPurchaseStatus(TRIAL_API, saved.token);
            if (purchase.status === 'connected') { setScreen('connected'); return; }
            if (purchase.status === 'ready_to_connect') { await showPaidHandoff(); return; }
            if (purchase.status === 'payment_pending') {
              setScreen(new URLSearchParams(window.location.search).get('guest_trial_payment') === 'cancel'
                ? 'payment_cancelled' : 'payment_pending');
              return;
            }
            if (purchase.status === 'refunded') { setScreen('refunded'); return; }
          } catch { /* An expired/invalid ticket is handled below. */ }
          await clearGuestTrialDeviceDraft(saved).catch(() => {});
          try { localStorage.removeItem(nextKey); } catch { /* No persistent token remains usable. */ }
          setSession(null);
        }
        setError(cause.status === 401 ? '体験の期限が切れました。新しく始められます。' : '接続を確認できません。もう一度お試しください。');
        setScreen('intro');
      }
    })();
    return () => { live = false; };
  }, [refresh]);

  async function continueRingTrial(restart = false) {
    if (busy) return;
    if (!restart && !session) {
      window.location.assign(ringUrl);
      return;
    }
    setBusy(true); setError('');
    try {
      const current = restart ? retainRingSession(key, await requestAccountTrial('start')) : session;
      if (restart) {
        if (session && session.token !== current.token) await clearGuestTrialDeviceDraft(session).catch(() => {});
        pendingDeviceDraft.current = null;
        setPhotoRecovery(null);
        setSession(current);
        setTranscript('');
        setLocked(false);
        setPendingBlob(null);
        setPendingAudioUrl('');
      }
      await refresh(current);
    } catch (cause) { setError(cause.message || '無料３問を開けませんでした。'); }
    finally { setBusy(false); }
  }

  async function begin() {
    setBusy(true); setError('');
    try {
      let current = session;
      if (!current) {
        ensureGuestTrialStorage(localStorage);
        const issued = await guestTrialRequest(TRIAL_API, 'start', { giftToken, ...(useCurrentFreeTrial ? {questionVersion:BOOK_CURRICULUM_VERSION} : {}) });
        current = storeGuestTrialSession(localStorage, key, issued);
        setSession(current);
      }
      const destination = await refresh(current);
      if (destination === 'choice') setScreen('theme_intro');
    } catch (cause) { setError(cause.message || '始められませんでした'); }
    finally { setBusy(false); }
  }

  async function fillTestAnswers() {
    if (!developmentPreview || !session || giftToken) return;
    setBusy(true); setError('');
    try {
      const { loadGuestTrialDemoAudio } = await import('./lib/guestTrialDemo.dev.js');
      const audio = await loadGuestTrialDemoAudio();
      for (const question of questions) {
        await guestTrialRequest(TRIAL_API, 'save', {
          sessionToken: session.token, questionId: question.id, audio,
        });
        const result = await guestTrialRequest(TRIAL_API, 'transcribe', {
          sessionToken: session.token, questionId: question.id,
        });
        if (!result.transcript?.trim()) throw new Error('テスト音声の文字起こしが空でした');
      }
      await guestTrialRequest(TRIAL_API, 'complete', { sessionToken: session.token });
      await refresh(session);
    } catch (cause) { setError(cause.message || 'テスト体験を準備できませんでした'); }
    finally { setBusy(false); }
  }

  async function saveRecording(_text, _duration, audioUrl, blob) {
    setScreen('saving'); setError(''); setBusy(true);
    setPendingBlob(blob);
    setPendingAudioUrl(audioUrl);
    setUploadDone(false);
    setCanRetryTranscription(true);
    const draft = await keepDeviceDraft({ kind: 'audio', blob, uploaded: false });
    await uploadAndTranscribe(blob, false, draft);
  }

  async function uploadAndTranscribe(blob, alreadyUploaded, draft = pendingDeviceDraft.current) {
    try {
      const currentId = questions[index].id;
      if (!alreadyUploaded) {
        await guestTrialRequest(TRIAL_API, 'save', {
          sessionToken: session.token, questionId: currentId, audio: blob,
        });
        setUploadDone(true);
        if (draft) {
          draft = await keepDeviceDraft({ ...draft, uploaded: true });
        }
      }
      const result = await guestTrialRequest(TRIAL_API, 'transcribe', {
        sessionToken: session.token, questionId: currentId,
      });
      await finishDeviceDraft(draft);
      setTranscript(result.transcript || '');
      setAnswers(previous => [...previous.filter(row => row.question_id !== currentId), {
        question_id: currentId, transcript: result.transcript || '', transcription_state: 'complete',
      }]);
      setScreen('review');
    } catch (cause) {
      setError(cause.message || '保存できませんでした');
      setCanRetryTranscription(cause.retryable !== false);
      setScreen('save_error');
    } finally { setBusy(false); }
  }

  async function next() {
    setBusy(true); setError('');
    try {
      const draft = await keepDeviceDraft({ kind: 'confirm', text: transcript, locked });
      const saved = await guestTrialRequest(TRIAL_API, 'confirm-answer', {
        sessionToken: session.token, questionId: currentQuestionId, text: transcript, locked,
      });
      await finishDeviceDraft(draft);
      const previousAnswer = answers.find(row => row.question_id === currentQuestionId);
      setAnswers(previous => [...previous.filter(row => row.question_id !== currentQuestionId), {
        ...previousAnswer, question_id: currentQuestionId, transcript: saved.transcript,
        transcription_state: 'complete', private_requested: saved.privateRequested,
        photo_ids: photos.map(photo => photo.id),
      }]);
      setTranscript(saved.transcript);
      setEditing(false);
      if (index < 2) {
        setIndex(index + 1); setPendingBlob(null); setPendingAudioUrl('');
        setTranscript(''); setLocked(false); setScreen('choice');
      } else {
        await guestTrialRequest(TRIAL_API, 'complete', { sessionToken: session.token });
        setScreen('finished');
      }
    } catch (cause) { setError(cause.message || '進めませんでした'); }
    finally { setBusy(false); }
  }

  async function sendPhotoDraft(draft) {
    if (photoRetryInProgress.current) return;
    photoRetryInProgress.current = true;
    try {
      const result = await guestTrialRequest(TRIAL_API, 'add-photo', {
        sessionToken: trialToken, questionId: draft.questionId, photo: draft.blob, photoId: draft.id,
      });
      await finishDeviceDraft(draft);
      setPhotos(previous => [...previous.filter(item => item.id !== result.photo.id), result.photo]);
      return result.photo;
    } finally {
      photoRetryInProgress.current = false;
    }
  }

  async function attachPhoto(photo) {
    const existing = pendingDeviceDraft.current;
    const draft = existing?.kind === 'photo' && existing.blob === photo
      ? existing : await keepDeviceDraft({ kind: 'photo', blob: photo, returnScreen: screen, text: transcript, locked });
    try {
      await sendPhotoDraft(draft);
      setPhotoRecovery(null);
    } catch (cause) {
      if (pendingDeviceDraft.current === draft) setPhotoRecovery(draft);
      throw cause;
    }
  }

  async function retryRecoveredPhoto() {
    if (busy || !photoRecovery) return;
    setBusy(true);
    setError('');
    try {
      await sendPhotoDraft(photoRecovery);
      setScreen(photoRecovery.returnScreen === 'review' ? 'review' : 'choice');
      setPhotoRecovery(null);
    } catch (cause) { setError(cause.message || '写真を保存できませんでした。'); }
    finally { setBusy(false); }
  }

  async function discardRecoveredPhoto() {
    if (busy || !photoRecovery || !window.confirm('未送信の写真を削除しますか？')) return;
    setBusy(true);
    setError('');
    try {
      await clearGuestTrialDeviceDraft(session, photoRecovery);
      pendingDeviceDraft.current = null;
      setScreen(photoRecovery.returnScreen === 'review' ? 'review' : 'choice');
      setPhotoRecovery(null);
    } catch { setError('未送信の写真を削除できませんでした。'); }
    finally { setBusy(false); }
  }

  function closePhotoEditor() {
    setPhotoOpen(false);
    if (pendingDeviceDraft.current?.kind === 'photo') setScreen('photo_recovery');
  }

  async function removePhoto(photo) {
    setBusy(true); setError('');
    try {
      await guestTrialRequest(TRIAL_API, 'remove-photo', {
        sessionToken: trialToken, questionId: currentQuestionId, photoId: photo.id,
      });
      setPhotos(previous => previous.filter(item => item.id !== photo.id));
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }

  async function saveWrittenAnswer() {
    const words = transcript.trim();
    if (!words) { setError('文章を入力してください'); return; }
    setBusy(true); setError('');
    try {
      const draft = await keepDeviceDraft({ kind: 'text', text: transcript });
      const saved = await guestTrialRequest(TRIAL_API, 'write', {
        sessionToken: session.token, questionId: questions[index].id, text: words,
      });
      await finishDeviceDraft(draft);
      setAnswers(previous => [...previous.filter(row => row.question_id !== questions[index].id), {
        question_id: questions[index].id, transcript: saved.transcript,
        transcription_state: 'complete', audio_path: null,
      }]);
      setTranscript(saved.transcript);
      setScreen('review');
    } catch (cause) { setError(cause.message || '文章を保存できませんでした'); }
    finally { setBusy(false); }
  }

  async function useWrittenWords() {
    const words = transcript.trim();
    if (!words) { setError('お話しした内容を入力してください'); return; }
    setBusy(true); setError('');
    try {
      const draft = await keepDeviceDraft({ kind: 'edit', text: transcript, blob: pendingBlob, uploaded: true });
      const saved = await guestTrialRequest(TRIAL_API, 'edit', {
        sessionToken: session.token, questionId: questions[index].id, text: words,
      });
      await finishDeviceDraft(draft);
      setTranscript(saved.transcript);
      setAnswers(previous => {
        const next = previous.filter(row => row.question_id !== questions[index].id);
        return [...next, { question_id: questions[index].id, transcript: saved.transcript,
          transcription_state: 'complete' }];
      });
      setEditing(false);
      setScreen('review');
    } catch (cause) { setError(cause.message || '文章を保存できませんでした'); }
    finally { setBusy(false); }
  }

  async function openConversion() {
    setBusy(true); setError('');
    try {
      const response = await guestTrialRequest(TRIAL_API, 'quote', { sessionToken: session.token });
      setQuote(response.quote);
      setScreen('conversion');
    } catch (cause) { setError(cause.message || '金額を確認できませんでした'); }
    finally { setBusy(false); }
  }

  async function prepareRingSave() {
    if (!session) return;
    setBusy(true); setError('');
    try {
      const { data: auth } = await supabaseClient.auth.getSession();
      if (!auth?.session) {
        window.location.assign(guestTrialRingLoginUrl(trialPersonId,window.location.search));
        return;
      }
      const people = await selfTrialPeople(supabaseClient);
      if (!people.length) {
        window.location.assign(guestTrialRingLoginUrl(trialPersonId,window.location.search));
        return;
      }
      if (trialPersonId && !people.some(item => item.id === trialPersonId)) {
        setError('無料3問を始めた家族アプリのアカウントでログインしてください。');
        return;
      }
      setSavePeople(trialPersonId ? people.filter(item => item.id === trialPersonId) : people);
      setSelectedSavePerson(trialPersonId || (people.length === 1 ? people[0].id : ''));
      if (await guestTrialBookStarted(supabaseClient)) {
        setError('このアカウントではBOOK制作を始めているため、無料３問を年輪に保存できません。');
        return;
      }
      setScreen('choose_person');
    } catch (cause) { setError(cause.message || '保存先を確認できませんでした。'); }
    finally { setBusy(false); }
  }

  async function confirmRingSave(replaceExisting = false) {
    if (!selectedSavePerson) { setError('語りを残す人物を選んでください。'); return; }
    setBusy(true); setError('');
    try {
      const saved = await saveGuestTrialToRing(supabaseClient,TRIAL_API,session,selectedSavePerson,3,
        { replaceExisting, audience:contextualSharing ? ringScopeDraft : null });
      if (saved.length !== 3) throw new Error('3問すべての保存を確認できませんでした。');
      setConfirmReplace(false);
      window.location.assign(`/app?person=${encodeURIComponent(selectedSavePerson)}&tab=ring&trial_saved=1${contextualSharing ? '&family_record_sharing=1' : ''}`);
    } catch (cause) {
      if (cause.code === 'BOOK_ALREADY_STARTED') {
        setConfirmReplace(false);
        setScreen('finished');
        setError('このアカウントではBOOK制作を始めているため、無料３問を年輪に保存できません。');
      } else if (cause.code === 'TRIAL_STORY_CONFLICT' && !replaceExisting) setConfirmReplace(true);
      else setError(cause.message || '年輪へ保存できませんでした。');
    }
    finally { setBusy(false); }
  }

  function openExit() {
    setError('');
    setShareStatus('');
    setConfirmDiscard(false);
    setExitReturnScreen(screen);
    setScreen('end_choice');
  }

  function saveAndExit() {
    if (fromRing) { window.location.assign(ringUrl); return; }
    setResumeUrl(guestTrialResumeUrl(window.location, session));
    setScreen('end_saved');
  }

  async function shareResumeUrl() {
    try {
      if (navigator.share) await navigator.share({ title: '無料3問の再開', url: resumeUrl });
      else { await navigator.clipboard.writeText(resumeUrl); setShareStatus('再開URLをコピーしました'); }
    } catch (cause) {
      if (cause?.name !== 'AbortError') setShareStatus('共有できませんでした。下のURLをコピーしてください。');
    }
  }

  async function discardAndExit() {
    setBusy(true); setError('');
    try {
      const result = await guestTrialRequest(TRIAL_API, 'discard', { sessionToken: session.token });
      if (result.status !== 'discarded') throw new Error('削除を確認できませんでした');
      await clearGuestTrialDeviceDraft(session).catch(() => {});
      localStorage.removeItem(key);
      clearGuestTrialPending(localStorage);
      window.location.replace(fromRing ? ringUrl : '/');
    } catch (cause) { setError(cause.message || '削除できませんでした。もう一度お試しください。'); }
    finally { setBusy(false); }
  }

  async function checkPayment() {
    setBusy(true); setError('');
    try {
      const state = await guestPurchaseStatus(TRIAL_API, session.token);
      if (state.status === 'ready_to_connect') await showPaidHandoff();
      else if (state.status === 'connected') setScreen('connected');
      else if (state.status === 'refunded') setScreen('refunded');
      else setError('まだお支払いの確定を確認できません。少し待ってからもう一度お試しください。');
    } catch (cause) { setError(cause.message || 'お支払いを確認できませんでした'); }
    finally { setBusy(false); }
  }

  async function beginLineHandoff() {
    setBusy(true); setError('');
    try {
      const { data: auth, error: sessionError } = await supabaseClient.auth.getSession();
      if (sessionError) throw sessionError;
      const { data: identity, error: userError } = auth?.session
        ? await supabaseClient.auth.getUser() : { data: { user: null }, error: null };
      if (userError) throw userError;
      if (identity?.user && hasLineIdentity(identity.user)) {
        setScreen('identity_name');
        return;
      }
      const redirect = new URL(window.location.href);
      redirect.searchParams.set('guest_trial', '1');
      redirect.searchParams.delete('guest_trial_payment');
      redirect.searchParams.delete('checkout_session');
      const { error: oauthError } = identity?.user
        ? await linkLineToCurrentAccount(supabaseClient, redirect.toString())
        : await startLineSignIn(supabaseClient, redirect.toString());
      if (oauthError) throw oauthError;
    } catch (cause) { setError(cause.message || 'LINEでの確認を始められませんでした'); }
    finally { setBusy(false); }
  }

  async function connectPaidStory() {
    if (!familyName.trim() || !givenName.trim()) {
      setError('お名前を入力してください');
      return;
    }
    setBusy(true); setError('');
    try {
      const { data: identity, error: userError } = await supabaseClient.auth.getUser();
      if (userError || !identity?.user || !hasLineIdentity(identity.user))
        throw new Error('先にLINEで本人確認してください');
      const { data: auth, error: sessionError } = await supabaseClient.auth.getSession();
      if (sessionError || !auth?.session?.access_token)
        throw new Error('本人確認をもう一度お試しください');
      const profile = {
        family_name: familyName.trim(), given_name: givenName.trim(),
        name: `${familyName.trim()} ${givenName.trim()}`,
        preferred_name: `${givenName.trim()}さん`,
      };
      const foundation = await ensureUserFoundation(identity.user.id, profile);
      await ensureUserQuestions(identity.user.id, foundation);
      await claimGuestPurchase(TRIAL_API, session.token, foundation.project.id, auth.session.access_token);
      setScreen('connected');
    } catch (cause) { setError(cause.message || '作品へ接続できませんでした'); }
    finally { setBusy(false); }
  }

  const stories = questions.map(question => {
    const answer = answers.find(row => row.question_id === question.id);
    return {
      id: question.id, question: question.content, title: '',
      text: answer?.transcript || '',
      audio: answer?.audio_path ? [{ id: question.id, asset_type: 'audio', storage_path: 'private' }] : [],
      photos: (answer?.photo_ids || []).map(id => ({id, questionId: question.id, asset_type: 'photo'})),
      state: answer?.transcription_state === 'complete' ? 'ready' : 'missing_audio',
    };
  });

  const deviceDraftWarning = deviceSaveFailed && <p role="alert" className="my-3 text-sm text-[#a6472d]">
    この端末に一時保存できませんでした。画面を閉じずに再試行してください。
  </p>;

  return <div className="app-container app-container--book-light guest-trial-flow min-h-[100dvh]" style={{ maxWidth: 'none', padding: 0 }}>
    <div className="min-h-[100dvh] w-full">
      {screen === 'loading' && <p className="px-7 py-20">体験を確認しています…</p>}
      {screen === 'ring_resume' && <GuestTrialResumeChoice completed={ringReview} canResume
        busy={busy} error={error} ringUrl={ringUrl} onResume={() => continueRingTrial()}
        onRestart={() => continueRingTrial(true)}/>}
      {screen === 'ring_load_error' && <main className="guest-trial-exit">
        <h1>無料３問を開けませんでした</h1><p role="alert">{error}</p>
        <button type="button" className="guest-trial-exit-primary" onClick={() => window.location.reload()}>もう一度試す</button>
        <a className="guest-trial-exit-back" href={ringUrl}>年輪へ戻る</a>
      </main>}
      {screen === 'intro' && <main className="mx-auto flex min-h-[100dvh] w-full max-w-[690px] flex-col justify-center px-[30px] text-center" style={{ paddingTop: 'calc(64px + env(safe-area-inset-top))', paddingBottom: 'calc(64px + env(safe-area-inset-bottom))' }}>
        <p className="text-[clamp(16px,4.2vw,22px)] tracking-[0.09em] text-[#28473e]" style={{ fontFamily: 'var(--font-display)' }}>たて糸♾️よこ糸</p>
        <h1 className="mt-[58px] text-[clamp(29px,7.1vw,43px)] font-medium leading-[1.75] tracking-[0.035em] sm:mt-[70px]" style={{ fontFamily: 'var(--font-display)' }}>質問を通じて<br />人生を振り返り、<br />言葉にする。</h1>
        <p className="mt-6 text-[clamp(18px,4.7vw,23px)] leading-[1.85] text-[#455650]">その体験をお試しいただけます。</p>
        <ul className="mx-auto mt-[46px] w-full max-w-[560px] space-y-5 text-left text-[clamp(16px,4.1vw,20px)] leading-[1.9] text-[#455650] sm:mt-[58px]">
          <li className="flex gap-3"><span aria-hidden="true">・</span><span>お名前や連絡先の登録は不要です。</span></li>
          <li className="flex gap-3"><span aria-hidden="true">・</span><span>この語りは、本編をご購入の際に<br />引き継ぐこともできます。</span></li>
        </ul>
        {giftToken && <p className="mt-5 text-sm leading-loose text-[#5b685f]">語った内容は、あなたが選ばない限り<br />贈り主に共有されません。</p>}
        <button type="button" disabled={busy || !key} onClick={begin} className="mx-auto mt-[60px] min-h-[72px] w-full max-w-[560px] rounded-full bg-[#28473e] px-7 py-5 text-[clamp(18px,4.7vw,22px)] text-[#f5f3ed] disabled:opacity-50 sm:mt-[76px]">{busy ? '準備しています…' : '「お試し３問」を始める'}</button>
        {error && <p role="alert" className="mt-6 text-[#a6472d]">{error}</p>}
      </main>}
      {screen === 'theme_intro' && <main className="answer-light-page flex min-h-[100dvh] px-6 py-10">
        <ChildhoodTrialIntro acrossThemes={questionVersion === BOOK_CURRICULUM_VERSION} onStart={() => setScreen('choice')} />
      </main>}
      {screen === 'choice' && <Scene1_MyPage
        question={questions[index]} userName="あなた"
        lightMode
        progress={{ currentIndex: index, total: 3 }}
        onBack={() => fromRing ? window.location.assign(ringUrl) : setScreen(index === 0 ? 'theme_intro' : 'intro')}
        onNext={() => setScreen('record')}
        onWrite={() => { setTranscript(''); setScreen('write'); }}
        onPhoto={() => setPhotoOpen(true)}
        photoDisabled={photos.length >= STORY_PHOTO_LIMIT || photoLoading || busy}
        photos={photos} onPhotoRemove={busy ? null : removePhoto}
        photoSaveState={photos.length ? 'saved' : 'idle'} photoFinishing={busy || photoLoading}
        beforePhotoFinish={<AnswerPrivacyControl locked={locked} onChange={setLocked} disabled={busy} />}
        onPhotoFinish={next}
        onEndToday={openExit}
      />}
      {screen === 'write' && <QuestionAnswerSurface question={questions[index]} userName="あなた"
        sectionLabel={questions[index].chapter_label} compactHint reviewingAnswer brightAnswer
        storyProgress={{currentIndex:index,total:3}} onBack={pendingDeviceDraft.current?.kind === 'text' ? undefined : ()=>setScreen('choice')}>
        <div className="inline-story-editor book-answer-writing">
          <GuestTrialPolishControls key={questions[index].id} session={session} question={questions[index]}
            text={transcript} onUse={setTranscript} disabled={busy} onSave={saveWrittenAnswer} boxBody />
        </div>
        {error && <p role="alert" className="mt-5 text-[#a6472d]">{error}</p>}
        {deviceDraftWarning}
      </QuestionAnswerSurface>}
      {screen === 'record' && <Scene_Recording key={questions[index].id} question={questions[index]}
        lightMode pairedQuestion
        storyProgress={{ currentIndex: index, total: 3 }} userName="あなた" onBack={() => setScreen('choice')}
        onComplete={saveRecording} />}
      {screen === 'record' && developmentPreview && !giftToken && <div className="px-7 pb-8 text-center">
        <button type="button" disabled={busy} onClick={fillTestAnswers}
          className="text-xs text-white/50 underline disabled:opacity-40">
          {busy ? 'デモ音声を確認中…' : '開発用：公開デモ音声で3問を完了する'}
        </button>
        {error && <p role="alert" className="mt-3 text-sm text-rose-200">{error}</p>}
      </div>}
      {screen === 'saving' && <QuestionAnswerSurface question={questions[index]} userName="あなた"
        sectionLabel={questions[index].chapter_label} brightAnswer storyProgress={{currentIndex:index,total:3}}>
        <p role="status">文字起こし中…</p>
      </QuestionAnswerSurface>}
      {screen === 'save_error' && <QuestionAnswerSurface question={questions[index]} userName="あなた"
        sectionLabel={questions[index].chapter_label} brightAnswer storyProgress={{currentIndex:index,total:3}}>
        <div className="w-full space-y-4 text-center">
          <p role="status">{uploadDone ? '録音は保存されています。' : '未送信の録音があります。'}</p>
          {pendingAudioUrl && <audio controls preload="metadata" src={pendingAudioUrl} className="w-full" />}
          {error && <p role="alert" className="text-[#a6472d]">{error}</p>}
          {deviceDraftWarning}
          {canRetryTranscription && <button type="button" disabled={busy}
            onClick={() => { setBusy(true); setError(''); setScreen('saving'); void uploadAndTranscribe(pendingBlob, uploadDone); }}
            className="answer-review__finish">{uploadDone ? '文字起こしを再試行する' : '録音を再送する'}</button>}
          {uploadDone && <>
            <textarea value={transcript} onChange={event => setTranscript(event.target.value)} rows={5}
              placeholder="話したことをここに入力" aria-label="話した内容"
              className="w-full rounded-xl border border-[#6e817c] bg-white p-4" />
            <button type="button" disabled={busy || !transcript.trim()} onClick={useWrittenWords}
              className="btn-quiet w-full py-4">入力した文章で進む</button>
          </>}
          <button type="button" disabled={busy} onClick={() => setScreen('record')}
            className="w-full py-3 underline">録音し直す</button>
        </div>
      </QuestionAnswerSurface>}
      {screen === 'photo_recovery' && photoRecovery && <QuestionAnswerSurface question={questions[index]} userName="あなた"
        sectionLabel={questions[index].chapter_label} brightAnswer storyProgress={{currentIndex:index,total:3}}>
        <div className="w-full space-y-4 text-center">
          <p role="status">この端末に未送信の写真があります。</p>
          {photoRecoveryUrl && <img src={photoRecoveryUrl} alt="未送信の切り抜き済み写真"
            className="mx-auto max-h-64 rounded-xl object-contain" />}
          {error && <p role="alert" className="text-[#a6472d]">{error}</p>}
          {deviceDraftWarning}
          <button type="button" disabled={busy} onClick={retryRecoveredPhoto}
            className="answer-review__finish">{busy ? '送信しています…' : '写真を再送する'}</button>
          <button type="button" disabled={busy} onClick={discardRecoveredPhoto} className="w-full py-3 underline">未送信の写真を取り消す</button>
          <button type="button" disabled={busy} onClick={openExit} className="w-full py-3 underline">今日はここまで</button>
        </div>
      </QuestionAnswerSurface>}
      {screen === 'review' && <Scene1_MyPage question={questions[index]} userName="あなた" sectionLabel={questions[index].chapter_label}
        storyProgress={{currentIndex:index,total:3}} lightMode expandSavedBody
        onBack={()=>editing ? setEditing(false) : setScreen('choice')}
        savedAnswer={{answer:{transcript_edited:transcript},photos,audio:pendingAudioUrl ? [{url:pendingAudioUrl}] : []}}
        onSavedPhotoRemove={busy ? undefined : removePhoto}
        draftBodyEditor={editing && <AnswerBodyEditor value={transcript} onChange={setTranscript}
          className="book-recording-text-edit"/>}
        recordingControls={<div className="book-answer-append-actions w-full space-y-2">
          <GuestTrialPolishControls key={currentQuestionId} session={session} question={questions[index]}
            text={transcript}
            onUse={setTranscript} onBlockedChange={setReviewBlocked}
            disabled={busy || editing || !transcript.trim()} reviewMode>
            <AnswerEntryChoices onVoice={busy ? undefined : ()=>setScreen('record')}
              onWrite={busy ? undefined : ()=>setEditing(value=>!value)}
              hasBody={Boolean(transcript.trim())}
              onPhoto={()=>setPhotoOpen(true)} photoDisabled={busy || photoLoading || photos.length>=STORY_PHOTO_LIMIT}/>
            {photos.length>=STORY_PHOTO_LIMIT && <p className="answer-save-status">{storyPhotoLimitMessage}</p>}
            <AnswerPrivacyControl locked={locked} onChange={setLocked} disabled={busy}/>
            <button type="button" className="answer-review__finish" onClick={next}
              disabled={busy || photoLoading || reviewBlocked || (!transcript.trim() && !photos.length)}>
              {index===2 ? '三つの問いを終える' : '次の問いへ'}
            </button>
          </GuestTrialPolishControls>
          {error && <p role="alert" className="mt-5 text-[#a6472d]">{error}</p>}
          {deviceDraftWarning}
        </div>}/>}
      <PhotoCorrectionFlow open={photoOpen} answerGutters awaitCompletion prepareDeviceDraft
        onClose={closePhotoEditor} onComplete={attachPhoto} />
      {screen === 'finished' && <main className="guest-trial-finished">
        <h1>３問の体験が終わりました。</h1>
        {!giftToken && <>
          <section className="guest-trial-finished-section">
            <strong className="guest-trial-finished-brand">たて糸♾️よこ糸BOOK</strong>
            <h2>一つの語りは、二つの作品に。</h2>
            <img className="guest-trial-finished-products" src="/site/hp-renewal/book-web-pair-mobile.jpg"
              alt="紙のBOOKと、声や写真に触れられるWebブック" width="1536" height="1024" loading="eager" />
            <p>今回の語りを引き継ぐこともできます。</p>
            <a className="guest-trial-finished-primary flex items-center justify-center" href={guestTrialPurchaseUrl(window.location, trialPersonId)}>この語りを引き継いでBOOKを始める</a>
            <a className="guest-trial-finished-site-link" href="https://www.tateito-yokoito.jp/" target="_blank" rel="noopener noreferrer">たて糸♾️よこ糸BOOKについて詳しく見る ↗</a>
          </section>
          <section className="guest-trial-finished-section guest-trial-finished-family">
            <h2>語りを保存して終了する</h2>
            <p>無料の家族アプリに保存できます。<br/>スマホで家系図とともに、<br/><strong>家族のチカラ</strong>を育んでいける場所です。</p>
            <button type="button" disabled={busy} onClick={prepareRingSave} className="guest-trial-finished-secondary">この語りを保存する</button>
            <button type="button" disabled={busy} onClick={openExit} className="guest-trial-finished-skip">保存せず終了する</button>
          </section>
        </>}
        {giftToken && <p className="mt-9 text-sm leading-loose text-white/55">語りは贈り主へ自動で共有されません。</p>}
        <details className="mt-12 text-left text-sm text-white/75"><summary>今回の３つの語りを読み返す</summary>
          <div className="guest-trial-finished-answers">{stories.map((story, storyIndex) => <StoryCard key={story.id} story={story} index={storyIndex}
            resolveMedia={async asset => {
              if (asset.asset_type === 'photo') {
                const {photos} = await guestTrialRequest(TRIAL_API, 'photos', {
                  sessionToken: session.token, questionId: asset.questionId,
                });
                const photo = photos.find(item => item.id === asset.id);
                if (!photo) throw new Error('写真が見つかりません');
                return photo.url;
              }
              const response = await guestTrialRequest(TRIAL_API, 'audio', { sessionToken: session.token, questionId: asset.id });
              return response.url;
            }} />)}</div>
        </details>
        {error && <p role="alert" className="guest-trial-exit-error">{error}</p>}
      </main>}
      {screen === 'choose_person' && <main className="mx-auto max-w-md px-7 py-16">
        <button type="button" onClick={() => setScreen('finished')} className="min-h-11 text-white/70">← 戻る</button>
        <h1 className="mt-8 text-2xl">誰の年輪に保存しますか？</h1>
        <p className="mt-4 leading-loose text-white/70">保存先の本人を確認してください。すでに無料3問の語りがある場合は、置き換える前に確認します。</p>
        <div className="mt-8 space-y-3">{savePeople.map(item => <label key={item.id}
          className="flex min-h-14 items-center gap-3 rounded-xl border border-white/30 px-5">
          <input type="radio" name="save-person" checked={selectedSavePerson===item.id}
            onChange={() => setSelectedSavePerson(item.id)}/>{item.display_name}</label>)}</div>
        {contextualSharing && sharingFailed && <p role="alert">共有範囲を読み込めませんでした。
          <button type="button" className="underline" onClick={()=>retrySharing(n=>n+1)}>再試行</button></p>}
        {contextualSharing && ringSharing?.personId===selectedSavePerson && ringScopeDraft && <>
          {ringSharing.setupFailed && <p role="status">家族グループの準備を確認できませんでした。
            <button type="button" disabled={busy} className="underline" onClick={()=>retrySharing(n=>n+1)}>再試行</button></p>}
          {!ringSharingOpen && <button type="button" className="mt-5 underline" onClick={()=>setRingSharingOpen(true)}>
            語りの共有範囲</button>}
          {ringSharingOpen && <FamilyRecordSharing label="語りの共有範囲"
            value={ringScopeDraft} onChange={setRingScopeDraft} groups={ringSharing.groups} saving={busy}
            help={(ringScopeDraft.scope==='group' && soloGroupHint(ringSharing.groups,ringScopeDraft.groupIds)) || (ringSharing.groups.length
              ? '保存する3問を読む相手を選べます。語りごとにあとから変更できます。'
              : '家族グループがまだありません。非公開で残してから、設定でグループを作れます。')}/>}
        </>}
        <button type="button" disabled={busy || !selectedSavePerson || (contextualSharing && (
          ringSharing?.personId!==selectedSavePerson || !ringScopeDraft
          || (ringScopeDraft.scope==='group' && !ringScopeDraft.groupIds.length)))} onClick={() => confirmRingSave()}
          className="mt-9 min-h-14 w-full rounded-full bg-[#e9e5d9] text-[#15243a] disabled:opacity-50">{busy ? '保存しています…' : 'この人の年輪に保存する'}</button>
        {confirmReplace && <div role="dialog" aria-modal="true" aria-labelledby="trial-replace-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-6">
          <div className="w-full max-w-sm rounded-2xl bg-[var(--book-surface)] p-6 text-[var(--book-ink)]">
            <h2 id="trial-replace-title" className="text-xl font-semibold">無料3問を置き換えますか？</h2>
            <p className="mt-4 text-sm leading-7">{savePeople.find(item => item.id === selectedSavePerson)?.display_name || 'この人'}さんの年輪にある無料3問の語りと添付画像を、今回の3問でまとめて置き換えます。以前の内容は元に戻せません。完成済みBOOKは変わりません。</p>
            <button type="button" disabled={busy} onClick={() => confirmRingSave(true)}
              className="trial-save-confirm-button mt-6 min-h-12 w-full rounded-full bg-[var(--book-primary)] text-white disabled:opacity-50">{busy ? '置き換えています…' : '3問を置き換える'}</button>
            <button type="button" disabled={busy} onClick={() => { setConfirmReplace(false); setError(''); }}
              className="mt-2 min-h-11 w-full text-[var(--book-muted)]">キャンセル</button>
          </div>
        </div>}
        {error && <p role="alert" className="mt-5 text-rose-200">{error}</p>}
      </main>}
      {screen === 'end_choice' && <main className="guest-trial-exit">
        <h1>ここで終了する</h1>
        <p>無料３問の開始から10日間、再開できます。</p>
        <button type="button" onClick={saveAndExit} className="guest-trial-exit-primary">10日間保存する</button>
        <button type="button" onClick={() => { setError(''); setConfirmDiscard(true); }} className="guest-trial-exit-secondary">保存せずに終了する</button>
        <button type="button" onClick={() => setScreen(exitReturnScreen)} className="guest-trial-exit-back">語りに戻る</button>
        {confirmDiscard && <dialog ref={discardDialogRef} className="guest-trial-discard-dialog" role="alertdialog"
          aria-labelledby="guest-trial-discard-prompt" aria-describedby="guest-trial-discard-description"
          onCancel={event => { event.preventDefault(); if (!busy) setConfirmDiscard(false); }}>
          <h2 id="guest-trial-discard-prompt">語りを削除しますか？</h2>
          <p id="guest-trial-discard-description">保存せず終了すると、残した語りは消えます。</p>
          <div className="guest-trial-discard-actions">
            <button type="button" autoFocus disabled={busy} onClick={() => { setConfirmDiscard(false); setError(''); }}
              className="guest-trial-exit-secondary">戻る</button>
            <button type="button" disabled={busy} onClick={discardAndExit} className="guest-trial-exit-primary">
              {busy ? '削除中…' : '削除して終了'}
            </button>
          </div>
          {error && <p role="alert" className="guest-trial-exit-error">{error}</p>}
        </dialog>}
      </main>}
      {screen === 'end_saved' && <main className="guest-trial-exit">
        <h1>再開URLを保存してください</h1>
        <p>有効期限は無料３問の開始から10日間です。URLを知っている人は語りを見られるため、他の人へ送らないでください。</p>
        <button type="button" onClick={shareResumeUrl} className="guest-trial-exit-primary">共有・コピーする</button>
        <input readOnly aria-label="再開URL" value={resumeUrl} onFocus={event => event.target.select()} />
        {shareStatus && <p role="status">{shareStatus}</p>}
        <button type="button" onClick={() => setScreen(exitReturnScreen)} className="guest-trial-exit-back">語りに戻る</button>
      </main>}
      {screen === 'conversion' && <>{(developmentPreview || !purchasePreviewEnabled) &&
        <p className="px-7 pt-5 text-center text-xs text-amber-100/75">
          {developmentPreview ? 'テスト用決済の確認画面です' : '接続確認用プレビュー・この画面から決済されません'}
        </p>}
        <TrialCompletionExperience stories={stories} mode="self" quote={quote} fastFlow reviewOnly={!purchasePreviewEnabled}
          onEvent={({ name }) => {
            // Conversion events are best-effort hints, not proof of purchase or
            // LINE friendship. Never send the speaker's words in event data.
            void guestTrialRequest(TRIAL_API, 'event', {
              sessionToken: session.token, eventName: name,
            }).catch(() => {});
          }}
          resolveMedia={async asset => {
            const response = await guestTrialRequest(TRIAL_API, 'audio', {
              sessionToken: session.token, questionId: asset.id,
            });
            return response.url;
          }}
          onApplyDiscount={async code => {
            const response = await guestTrialRequest(TRIAL_API, 'quote', {
              sessionToken: session.token, discountCode: code,
            });
            return response.quote;
          }}
          onPurchase={async options => {
            if (!purchasePreviewEnabled) throw new Error('決済への接続はまだ検証中です。このプレビューから注文は作成しません。');
            const result = await guestCheckout(TRIAL_API, session.token, options);
            if (!result.url?.startsWith('https://checkout.stripe.com/'))
              throw new Error('安全な決済画面を確認できませんでした');
            window.location.assign(result.url);
          }}
          onFinish={openExit} /></>}
      {screen === 'payment_pending' && <main className="px-7 py-24 text-center">
        <h1 className="text-2xl">お支払いを確認しています</h1>
        <p className="mt-7 leading-loose text-white/65">確認後、この端末から本編へ進めます。<br />まだLINEでの本人確認は必要ありません。</p>
        <button type="button" disabled={busy} onClick={checkPayment}
          className="mt-10 w-full rounded-full bg-[#e9e5d9] px-7 py-4 text-[#15243a] disabled:opacity-50">{busy ? '確認中…' : 'お支払いを確認する'}</button>
        <button type="button" disabled={busy} onClick={openConversion}
          className="mt-8 w-full text-sm text-white/65 underline">申し込みを見直す</button>
        {error && <p role="alert" className="mt-5 text-rose-200">{error}</p>}
      </main>}
      {screen === 'payment_cancelled' && <main className="px-7 py-24 text-center">
        <h1 className="text-2xl">お支払いは、まだ完了していません</h1>
        <p className="mt-7 leading-loose text-white/65">今は決めずに終えても大丈夫です。<br />この端末から、また続きを見られます。</p>
        <button type="button" disabled={busy} onClick={checkPayment}
          className="mt-10 w-full rounded-full bg-[#e9e5d9] px-7 py-4 text-[#15243a] disabled:opacity-50">{busy ? '確認中…' : 'お支払いを確認する'}</button>
        <button type="button" disabled={busy} onClick={openConversion}
          className="mt-8 block w-full text-sm text-white/65 underline">もう一度、申し込みを見る</button>
        <button type="button" onClick={() => setScreen('end')}
          className="mt-8 block w-full text-sm text-white/65 underline">今日はここまで</button>
        {error && <p role="alert" className="mt-5 text-rose-200">{error}</p>}
      </main>}
      {screen === 'paid' && <main className="px-7 py-24 text-center">
        <h1 className="text-2xl">お支払いを確認しました</h1>
        <p className="mt-7 leading-loose text-white/65">ここから本編を始めます。<br />語りを守るため、LINEで本人確認します。</p>
        <button type="button" disabled={busy} onClick={beginLineHandoff}
          className="mt-10 w-full rounded-full bg-[#e9e5d9] px-7 py-4 text-[#15243a] disabled:opacity-50">{busy ? '準備中…' : 'LINEで続ける'}</button>
        {error && <p role="alert" className="mt-5 text-rose-200">{error}</p>}
      </main>}
      {screen === 'identity_name' && <main className="px-7 py-20 text-center">
        <h1 className="text-2xl">お名前を教えてください</h1>
        <p className="mt-5 text-sm text-white/60">本編の作品に使います。</p>
        <div className="mt-9 grid grid-cols-2 gap-3">
          <input aria-label="姓" placeholder="姓" autoComplete="family-name" value={familyName}
            onChange={event => setFamilyName(event.target.value)} className="min-w-0 rounded-xl border border-white/25 bg-white/10 p-4 text-white" />
          <input aria-label="名" placeholder="名" autoComplete="given-name" value={givenName}
            onChange={event => setGivenName(event.target.value)} className="min-w-0 rounded-xl border border-white/25 bg-white/10 p-4 text-white" />
        </div>
        <button type="button" disabled={busy} onClick={connectPaidStory}
          className="mt-9 w-full rounded-full bg-[#e9e5d9] px-7 py-4 text-[#15243a] disabled:opacity-50">{busy ? '作品につないでいます…' : '本編を始める準備へ'}</button>
        {error && <p role="alert" className="mt-5 text-rose-200">{error}</p>}
        {error && <a href="mailto:sugawara@saltlight.co.jp?subject=%E6%9C%AC%E7%B7%A8%E3%81%B8%E3%81%AE%E6%8E%A5%E7%B6%9A%E3%81%AE%E7%9B%B8%E8%AB%87"
          className="mt-6 block text-sm text-white/65 underline">解決しないときは相談する</a>}
      </main>}
      {screen === 'connected' && <main className="px-7 py-24 text-center">
        <h1 className="text-2xl">語りが作品につながりました</h1>
        <p className="mt-7 leading-loose text-white/65">次に、無料の3問を本編へ引き継ぐか選べます。</p>
        <a href="/?app=1" className="mt-10 block w-full rounded-full bg-[#e9e5d9] px-7 py-4 text-[#15243a]">本編へ進む</a>
      </main>}
      {screen === 'refunded' && <main className="px-7 py-24 text-center">
        <h1 className="text-2xl">お支払いは取り消されています</h1>
        <p className="mt-7 leading-loose text-white/65">作品への接続は行いません。</p>
      </main>}
      {screen === 'end' && <main className="px-7 py-28 text-center leading-loose">
        <h1 className="text-2xl">今日はここまで。</h1>
        <p className="mt-7 text-white/60">この端末では、期限まで語りを再び開けます。</p>
        <button type="button" className="mt-8 underline" onClick={() => { void refresh(session).catch(() => setError('続きを確認できませんでした。もう一度お試しください。')); }}>語りに戻る</button>
      </main>}
    </div>
  </div>;
}
