import { curriculumTheme } from './lib/bookCurriculum.js';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, X } from 'lucide-react';
import { AnswerPhotoStrip, AnswerReview, AnswerSaveStatus, AnswerSummary } from './AnswerInputUI.jsx';
import { AnswerTextCandidate, AnswerTextFields } from './AnswerTextShared.jsx';
import { PhotoCorrectionFlow, RecordingQuestionPrompt, Scene_Recording } from './App.jsx';
import { QuestionCopy } from './QuestionCopy.jsx';
import './story-request.css';
import { invokeStoryRequest } from './StoryRequestComposer.jsx';
import { STORY_THEMES } from './lib/storyThemes.js';
import { audioDraftKey, saveAudioDraft, loadAudioDraft, removeAudioDraft } from './lib/storyRequestAudioDraft.js';

const siteUrl = 'https://www.tateito-yokoito.jp/';
const primary = 'story-request-button story-request-button--primary';
const secondary = 'story-request-button';
const localKey = id => `tateyoko:story-request:${id}:v1`;
const niceName = value => { const text = String(value || '').trim(); return text.endsWith('さん') ? text : `${text}さん`; };
const requestBody = (requestId, requestToken, extra) => ({ requestId, requestToken, ...extra });
const sameRecordings = (first = [], second = []) => first.length === second.length
  && first.every((item, index) => item.path === second[index]?.path && item.transcript === second[index]?.transcript);


export default function StoryRequestRecipient({ client, requestId, requestToken }) {
  const [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [request, setRequest] = useState(null), [drafts, setDrafts] = useState({});
  const [screen, setScreen] = useState('intro'), [index, setIndex] = useState(0), [mode, setMode] = useState('choose');
  const [busy, setBusy] = useState(false), [showStyles, setShowStyles] = useState(false);
  const [consent, setConsent] = useState(false), [responderName, setResponderName] = useState('');
  const [conflicts, setConflicts] = useState({});
  const [candidate, setCandidate] = useState(null);
  const [pendingAudio, setPendingAudio] = useState(false);
  const [media, setMedia] = useState({});
  const [photoOpen, setPhotoOpen] = useState(false);
  const [saveStates, setSaveStates] = useState({});
  const recordingGuard = useRef(null);
  const registerRecordingGuard = useCallback(guard => { recordingGuard.current = guard; }, []);
  const retainedRecording = useRef(null);
  const photoTransfer = useRef(null);
  const local = useRef({ answers: {}, revisions: {}, pendingDiscards: {} });
  const syncTimer = useRef(null);
  const syncQueue = useRef({});
  const invoke = extra => invokeStoryRequest(client, requestBody(requestId, requestToken, extra));
  const question = request?.questions?.[index];
  const answer = question ? local.current.answers[question.id] || { text: '', audioRecords: [] } : null;
  const answered = useMemo(() => (request?.questions || []).every(q => Boolean(local.current.answers[q.id]?.text?.trim())), [request, drafts]);
  const update = () => setDrafts({ ...local.current.answers });
  const persist = () => { try { localStorage.setItem(localKey(requestId), JSON.stringify(local.current)); update(); return true; } catch { setError('端末に保存できません。空き容量をご確認ください。'); return false; } };

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const data = await invoke({ action: 'preview' });
        if (!live) return;
        setRequest(data.request);
        setResponderName(data.request.recipientName || '');
        let stored = null;
        try { stored = JSON.parse(localStorage.getItem(localKey(requestId)) || 'null'); } catch {}
        local.current = stored && typeof stored === 'object' ? {
          answers: stored.answers || {}, revisions: stored.revisions || {}, pendingDiscards: stored.pendingDiscards || {}
        } : { answers: {}, revisions: {}, pendingDiscards: {} };
        const nextConflicts = {};
        for (const remote of data.drafts || []) {
          const key = remote.question_key;
          const own = local.current.answers[key];
          const knownRevision = local.current.revisions[key] || 0;
          local.current.revisions[key] = remote.revision;
          if (local.current.pendingDiscards[key]) continue;
          if (own?.dirty && knownRevision !== remote.revision) {
            const sameDraft = !remote.discarded_at && own.text === remote.draft_text
              && sameRecordings(own.audioRecords, remote.audio_records)
              && JSON.stringify(own.photoPaths || []) === JSON.stringify(remote.photo_paths || []);
            if (sameDraft) own.dirty = false;
            else nextConflicts[key] = remote;
          } else if (!own?.dirty && remote.discarded_at) delete local.current.answers[key];
          else if (!own?.dirty) local.current.answers[key] = { ...own, text: remote.draft_text,
            audioRecords: remote.audio_records || own?.audioRecords || [],
            photoPaths: remote.photo_paths || own?.photoPaths || [], dirty: false };
        }
        setConflicts(nextConflicts);
        persist();
        if (data.request.submitted) setScreen('done');
      } catch (cause) { if (live) setError(cause.message); }
      finally { if (live) setLoading(false); }
    })();
    return () => { live = false; window.clearTimeout(syncTimer.current); };
  }, [requestId, requestToken]);

  useEffect(() => {
    if (!request) return;
    const retry = () => Object.keys(local.current.pendingDiscards || {}).forEach(key => { void discardServer(key); });
    window.addEventListener('online', retry); retry();
    return () => window.removeEventListener('online', retry);
  }, [request]);

  useEffect(() => {
    if (!question || screen !== 'question') return;
    let active = true;
    loadAudioDraft(audioDraftKey(requestId, question.id))
      .then(blob => { if (active) setPendingAudio(Boolean(blob)); })
      .catch(() => { if (active) setError('端末の録音保存領域を確認できません。'); });
    return () => { active = false; };
  }, [requestId, question?.id, screen]);

  const mediaKey = JSON.stringify([answer?.photoPaths || [], (answer?.audioRecords || []).map(item => item.path)]);
  const mediaRevision = question ? local.current.revisions[question.id] : null;
  useEffect(() => {
    if (!question || screen !== 'question' || mediaKey === '[[],[]]') return;
    let active = true;
    invoke({ action: 'draft_photos', questionKey: question.id }).then(result => {
      if (active) setMedia(current => ({ ...current, [question.id]: result }));
    }).catch(() => {});
    return () => { active = false; };
  }, [question?.id, screen, mediaKey, mediaRevision]);

  const openPhotoPicker = () => { setError(''); setPhotoOpen(true); };
  const answerMedia = key => {
    const draft = local.current.answers[key];
    return {
      photos: (media[key]?.photos || []).filter(photo => draft?.photoPaths?.includes(photo.id)),
      audio: (media[key]?.audio || []).filter(clip => draft?.audioRecords?.some(item => item.path === clip.id)),
    };
  };
  const { photos:visiblePhotos, audio:visibleAudio } = answerMedia(question?.id);
  const saveState = conflicts[question?.id] ? 'conflict' : saveStates[question?.id]
    || (answer?.dirty ? 'device_only' : answer?.text ? 'saved' : 'idle');
  const photoDisabled = busy || (answer?.photoPaths?.length || 0) >= 3;
  const setAnswer = (key, patch) => {
    const previous = local.current.answers[key];
    local.current.answers[key] = { ...(previous || { text: '', audioRecords: [] }), ...patch };
    if (!persist()) { if (previous) local.current.answers[key] = previous; else delete local.current.answers[key]; return false; }
    return true;
  };
  const syncText = key => {
    const previous = syncQueue.current[key] || Promise.resolve();
    const next = previous.catch(() => {}).then(async () => {
      setSaveStates(current => ({ ...current, [key]: 'saving' }));
      try {
        await syncCurrent(key);
        setSaveStates(current => ({ ...current, [key]: local.current.answers[key]?.dirty ? 'device_only' : 'saved' }));
      } catch (cause) {
        setSaveStates(current => ({ ...current, [key]: cause.conflict ? 'conflict' : 'failed' }));
        throw cause;
      }
    });
    syncQueue.current[key] = next;
    return next;
  };
  const syncCurrent = async key => {
    const snapshot = local.current.answers[key]?.text || '';
    const audioSnapshot = local.current.answers[key]?.audioRecords || [];
    const photoSnapshot = local.current.answers[key]?.photoPaths || [];
    if (!local.current.answers[key]?.dirty || conflicts[key] || local.current.pendingDiscards[key]) return;
    try {
      const data = await invoke({ action: 'save_draft', questionKey: key, text: snapshot,
        audioRecords: audioSnapshot, photoPaths: photoSnapshot,
        expectedRevision: local.current.revisions[key] || 0 });
      local.current.revisions[key] = data.revision;
      if (local.current.answers[key]?.text === snapshot
        && sameRecordings(local.current.answers[key]?.audioRecords, audioSnapshot)
        && JSON.stringify(local.current.answers[key]?.photoPaths || []) === JSON.stringify(photoSnapshot)) local.current.answers[key].dirty = false;
      persist();
      if (local.current.answers[key]?.dirty) await syncCurrent(key);
    } catch (cause) {
      if (cause.conflict) {
        setConflicts(current => ({ ...current, [key]: cause.serverDraft || { draft_text: '' } }));
      }
      throw cause;
    }
  };
  const editText = text => {
    if (!setAnswer(question.id, { text, dirty: true })) return;
    setSaveStates(current => ({ ...current, [question.id]: 'device_only' }));
    window.clearTimeout(syncTimer.current);
    syncTimer.current = window.setTimeout(() => { void syncText(question.id).catch(() => {}); }, 900);
  };
  const resolveConflict = choice => {
    const remote = conflicts[question.id];
    if (!remote) return;
    if (choice === 'remote') setAnswer(question.id, { text: remote.draft_text || '', audioRecords: remote.audio_records || [],
      photoPaths: remote.photo_paths || [], dirty: false });
    else setAnswer(question.id, { dirty: true });
    local.current.revisions[question.id] = remote.revision || 0;
    setConflicts(current => { const next = { ...current }; delete next[question.id]; return next; });
    if (choice === 'local') window.setTimeout(() => { void syncText(question.id).catch(() => {}); }, 0);
  };
  const discardServer = async key => {
    try {
      const data = await invoke({ action: 'discard_draft', questionKey: key,
        expectedRevision: local.current.revisions[key] || 0 });
      local.current.revisions[key] = data.revision;
      delete local.current.pendingDiscards[key];
      persist();
    } catch (cause) {
      if (cause.conflict) {
        const remote = cause.serverDraft;
        if (remote?.discarded_at) { delete local.current.pendingDiscards[key]; local.current.revisions[key] = remote.revision; persist(); }
        else if (remote?.revision != null) { local.current.revisions[key] = remote.revision; void discardServer(key); }
      }
    }
  };
  const discard = () => {
    if (!window.confirm('編集中の文章を破棄して終了しますか？ 破棄すると、編集前の文章に戻ります。')) return;
    local.current.pendingDiscards[question.id] = true;
    delete local.current.answers[question.id];
    if (!persist()) return;
    if (retainedRecording.current?.key === question.id) retainedRecording.current = null;
    setPendingAudio(false);
    void removeAudioDraft(audioDraftKey(requestId, question.id)).catch(() => {});
    void discardServer(question.id);
    setMode('choose');
  };
  const transcribeRecording = async (key, path) => {
    const result = await invoke({ action: 'transcribe', path });
    const draft = local.current.answers[key];
    const record = draft?.audioRecords?.find(item => item.path === path);
    if (!record || record.transcript) return;
    const text = [draft.text?.trim(), String(result.transcript || '').trim()].filter(Boolean).join('\n\n');
    const audioRecords = draft.audioRecords.map(item => item.path === path ? { ...item, transcript:result.transcript } : item);
    if (!setAnswer(key, { text, audioRecords, dirty:true })) throw new Error('文字起こしを端末に保存できませんでした。');
    setMode('review');
    await syncText(key);
  };
  const uploadAndTranscribe = async blob => {
    const key = question.id;
    const draftKey = audioDraftKey(requestId, key);
    setBusy(true); setError('');
    try {
      if (blob) {
        retainedRecording.current = { key, blob };
        setPendingAudio(true);
        await saveAudioDraft(draftKey, blob);
      }
      let path = local.current.answers[key]?.pendingUploadPath;
      if (!path) {
        const retained = retainedRecording.current;
        const retainedBlob = (retained?.key === key ? retained.blob : null) || await loadAudioDraft(draftKey);
        if (!retainedBlob) throw new Error('端末内の録音が見つかりません。');
        const signed = await invoke({ action: 'sign_upload', kind: 'audio', mimeType: retainedBlob.type });
        const { error: uploadError } = await client.storage.from('memory-contributions')
          .uploadToSignedUrl(signed.path, signed.token, retainedBlob, { contentType: retainedBlob.type.split(';')[0] });
        if (uploadError) throw uploadError;
        path = signed.path;
        const earlier = local.current.answers[key]?.audioRecords || [];
        if (!setAnswer(key, { audioRecords: [...earlier, { path, transcript:'', purpose:'answer' }], pendingUploadPath:path, dirty:true }))
          throw new Error('録音を端末に記録できませんでした。');
      }
      await syncText(key);
      if (local.current.answers[key]?.dirty) throw new Error('先に下書きの競合を解消してください。');
      await removeAudioDraft(draftKey);
      retainedRecording.current = null;
      setPendingAudio(false);
      setAnswer(key, { pendingUploadPath:null });
      await transcribeRecording(key, path);
      return true;
    } catch (cause) {
      setMode('review');
      setError(`${cause.message} 録音の送信または文字起こしを再試行できます。`);
      return true;
    } finally { setBusy(false); }
  };
  const retryTranscript = async () => {
    const record = answer?.audioRecords?.find(item => !item.transcript);
    if (!record) return;
    setBusy(true); setError('');
    try { await transcribeRecording(question.id, record.path); }
    catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  };
  const uploadPhoto = async file => {
    const key = question?.id;
    if (!file || !key) return;
    if (file.size > 15_000_000 || !['image/jpeg','image/png','image/webp','image/heic','image/heif'].includes(file.type))
      throw new Error('15MB以下の対応形式の写真を選んでください。');
    let transfer = photoTransfer.current;
    if (transfer?.key !== key || transfer.file !== file) {
      if ((local.current.answers[key]?.photoPaths || []).length >= 3) throw new Error('写真は1問につき3枚までです。');
      transfer = { key, file, path:null };
      photoTransfer.current = transfer;
    }
    setBusy(true); setError('');
    try {
      if (!transfer.path) {
        const signed = await invoke({ action: 'sign_upload', kind: 'photo', mimeType: file.type });
        const { error: uploadError } = await client.storage.from('memory-contributions')
          .uploadToSignedUrl(signed.path, signed.token, file, { contentType: file.type });
        if (uploadError) throw uploadError;
        transfer.path = signed.path;
      }
      const paths = local.current.answers[key]?.photoPaths || [];
      if (!paths.includes(transfer.path) && !setAnswer(key, { photoPaths:[...paths,transfer.path], dirty:true }))
        throw new Error('端末に写真を記録できませんでした。');
      await syncText(key);
      if (local.current.answers[key]?.dirty) throw new Error('先に下書きの競合を解消してください。');
      photoTransfer.current = null;
    } finally { setBusy(false); }
  };
  const removePhoto = path => {
    if (!setAnswer(question.id, { photoPaths: (answer?.photoPaths || []).filter(item => item !== path), dirty: true })) return;
    void syncText(question.id).catch(() => {});
  };
  const chooseStyle = async style => {
    setShowStyles(false);
    if (style === 'clean') { setCandidate(null); return; }
    setBusy(true); setError('');
    try { const result = await invoke({ action: 'polish', questionKey: question.id,
      text: answer.text, style });
      setCandidate({ text: result.candidate, original: answer.text });
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  };
  const advance = async () => {
    setBusy(true); setError('');
    try {
      if (!answer?.text?.trim()) throw new Error('文章を入力するか、録音してください。');
      await syncText(question.id);
      if (local.current.answers[question.id]?.dirty) throw new Error('サーバーに下書きを保存できませんでした。通信を確認して再試行してください。');
      if (conflicts[question.id]) throw new Error('別の端末の下書きを確認してください。');
      setShowStyles(false);
      if (index + 1 < request.questions.length) { setIndex(index + 1); setMode('choose'); }
      else setScreen('confirm');
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  };
  const submit = async () => {
    setBusy(true); setError('');
    try {
      if (!consent) throw new Error('掲載について確認してください。');
      for (const item of request.questions) {
        if (local.current.answers[item.id]?.dirty) await syncText(item.id);
        if (local.current.answers[item.id]?.dirty || conflicts[item.id]) throw new Error('保存できていない回答をご確認ください。');
      }
      const answers = request.questions.map(q => ({ questionKey: q.id,
        text: local.current.answers[q.id]?.text || '', audioRecords: local.current.answers[q.id]?.audioRecords || [],
        photoPaths: local.current.answers[q.id]?.photoPaths || [] }));
      await invoke({ action: 'submit', responderName, publicationConsent: true, answers });
      try { localStorage.removeItem(localKey(requestId)); } catch {}
      setScreen('done');
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  };

  if (loading) return <main className="answer-light min-h-screen p-8 text-center">読み込んでいます…</main>;
  if (!request) return <main className="answer-light min-h-screen p-8 text-center">{error || 'この依頼を開けませんでした。'}</main>;
  const themeCode = question?.themeCode ?? request.themeCode;
  const theme = (curriculumTheme(themeCode) || STORY_THEMES.find(item => item.code === themeCode))?.label || '';
  const back = () => {
    if (busy) return;
    if (screen === 'question' && mode === 'voice') {
      if (recordingGuard.current) recordingGuard.current(() => setMode('choose'));
      else setMode('choose');
    } else if (screen === 'question') { setCandidate(null); setShowStyles(false); setScreen('intro'); }
    else if (screen === 'confirm') setScreen('question');
    else history.back();
  };
  const retrySave = () => { setError(''); void syncText(question.id).catch(cause => setError(cause.message)); };
  const audioUploadPending = pendingAudio || Boolean(answer?.pendingUploadPath);
  return <div className="answer-light story-request-recipient"><main className="answer-flow-column">
    {screen !== 'done' && <button type="button" className="mb-7 flex min-h-11 items-center gap-1 self-start text-[1rem] story-request-muted" onClick={back} disabled={busy}><ChevronLeft size={18}/>戻る</button>}
    {screen === 'intro' && <>
      <div className="pt-3"><p className="text-center text-sm story-request-muted">{niceName(request.recipientName)}へ</p>
        <h1 className="story-request-invitation"><span>あなたに、聞いてみたい</span><span>ことがあります。</span></h1></div>
      <p className="mt-6 leading-[1.8]">声でも、文章でも。<br/>思い出したことを、あなたの言葉でお聞かせください。</p>
      <button type="button" className={`${primary} mt-7`} onClick={() => setScreen('question')}>質問を見る →</button>
      <p className="mt-6 text-[0.95rem] leading-[1.8] story-request-muted">回答は{request.requesterName ? niceName(request.requesterName) : '依頼した方'}の「たて糸♾️よこ糸ブック」に収録されることがあります。</p>
      <details className="mt-3 text-[0.95rem] leading-[1.8] story-request-muted"><summary className="cursor-pointer underline underline-offset-4">掲載について詳しく見る ＋</summary><p className="mt-3">送信した文章や、声で答えた場合の音声・写真は、依頼した方が確認し、掲載を選んだ場合にBOOKやWebブックに収録されます。掲載の確認は送信直前に行います。</p></details>
      <a href={siteUrl} target="_blank" rel="noopener noreferrer" className="mt-10 self-start text-[0.95rem] story-request-muted underline underline-offset-4">たて糸♾️よこ糸について知る ↗</a>
    </>}
    {screen === 'question' && question && <>
      <div className="mb-6 flex items-center justify-end text-sm story-request-muted">{index + 1} / {request.questions.length}</div>
      {theme && <p className="story-request-muted text-center mb-2">{theme}</p>}
      <RecordingQuestionPrompt asHeading question={{ content:question.prompt }}
        guidanceOverride={question.hints ? [question.hints] : []}/>
      {question.showTimeEstimate && <p className="mb-5 text-sm leading-relaxed story-request-muted">目安：3分程度（一言でも大歓迎です）</p>}
      {conflicts[question.id] ? <div className="space-y-4"><h3 className="text-lg">下書きが2つあります</h3>
        <div className="rounded-xl bg-[#f5f3ed] p-4 text-[#18243a]"><p>この端末</p><p className="whitespace-pre-wrap">{answer?.text}</p></div>
        <div className="rounded-xl bg-[#f5f3ed] p-4 text-[#18243a]"><p>別の端末</p><p className="whitespace-pre-wrap">{conflicts[question.id].draft_text}</p></div>
        <button type="button" className={primary} onClick={() => resolveConflict('local')}>この端末の文章で続ける</button>
        <button type="button" className={secondary} onClick={() => resolveConflict('remote')}>別の端末の文章で続ける</button>
      </div> : <>
        {mode === 'choose' && <AnswerReview
          body={answer?.text || ''} photos={visiblePhotos} audio={visibleAudio}
          onRemovePhoto={busy ? undefined : photo => removePhoto(photo.id)}
          onOpenPhoto={photo => window.open(photo.url, '_blank', 'noopener,noreferrer')}
          onVoice={busy || audioUploadPending ? undefined : () => setMode('voice')} voiceLabel="声で答える"
          onWrite={busy ? undefined : () => setMode('write')}
          onPhoto={openPhotoPicker} photoDisabled={photoDisabled} finishLabel="回答を確認する"
          onFinish={advance} canFinish={!busy && !audioUploadPending && Boolean(answer?.text?.trim())}
          saveState={saveState} onRetry={retrySave}
        />}
        {mode === 'voice' && <Scene_Recording question={{content:question.prompt}} lightMode controlsOnly maxDurationSeconds={Infinity}
          registerExitGuard={registerRecordingGuard}
          preRecordNotice="録音した声は、文字起こしのため外部AIへ送信します。"
          onComplete={async (_transcript, _seconds, url, blob) => {
            try { return await uploadAndTranscribe(blob); }
            finally { if (url) URL.revokeObjectURL(url); }
          }}/>}
        {busy && mode === 'voice' && <p role="status" className="text-sm story-request-muted">録音を保存し、文字にしています…</p>}
        {(mode === 'write' || mode === 'review') && <div className="flex flex-col">
          {candidate ? <><details className="mb-3"><summary>元の文章を見る</summary>
            <p className="whitespace-pre-wrap">{candidate.original}</p></details>
            <AnswerTextCandidate light candidate={candidate} onDiscard={() => setCandidate(null)}
              onUse={() => { editText(candidate.text); setCandidate(null); }}/></>
            : <AnswerTextFields value={answer?.text || ''} onChange={editText} busy={busy} inputDisabled={busy}
              showStyles={showStyles} onToggleStyles={() => setShowStyles(value => !value)} onPolish={chooseStyle}
              onSave={advance} saveDisabled={audioUploadPending} onDiscard={discard}
              status={<AnswerSaveStatus state={saveState} onRetry={retrySave}/>} boxBody/>}
          {!candidate && visibleAudio.length > 0 && <AnswerSummary audio={visibleAudio}/>}
          {mode === 'review' && !candidate && !audioUploadPending && <button type="button" disabled={busy}
            className="mt-3 min-h-11 text-sm story-request-muted" onClick={() => setMode('voice')}>もう一度話す</button>}
        </div>}
        {audioUploadPending && <button type="button" disabled={busy} className={secondary}
          onClick={() => void uploadAndTranscribe(null)}>端末に残った録音を送る</button>}
        {!audioUploadPending && answer?.audioRecords?.some(item => !item.transcript) &&
          <button type="button" disabled={busy} className={secondary} onClick={retryTranscript}>文字起こしを再試行</button>}
        {mode !== 'choose' && <div className="story-request-media">
          <button type="button" className={secondary} disabled={photoDisabled} onClick={openPhotoPicker}>写真を添える</button>
          <AnswerPhotoStrip photos={visiblePhotos} onOpen={photo => window.open(photo.url, '_blank', 'noopener,noreferrer')} onRemove={busy ? undefined : photo => removePhoto(photo.id)}/>
        </div>}
        {answer?.photoPaths?.filter(path => !visiblePhotos.some(photo => photo.id === path)).map((path) =>
          <div key={path} className="story-request-media-item"><span>添えた写真</span>
            <button type="button" disabled={busy} aria-label="写真を外す" onClick={() => removePhoto(path)}><X size={18}/></button>
          </div>)}
      </>}
      {error && <p role="alert" className="mt-4 text-sm story-request-error">{error}</p>}
      {photoOpen && <PhotoCorrectionFlow open awaitCompletion onClose={() => setPhotoOpen(false)}
        onUseOriginal={uploadPhoto} onComplete={uploadPhoto}/>}
    </>}
    {screen === 'confirm' && <div className="space-y-6"><h1 className="text-narrative text-[1.5rem]">回答を送る前に</h1>
      {request.questions.map((item, itemIndex) => <section key={item.id} className="story-request-confirm-answer">
        {request.questions.length > 1 && <h2 lang="ja"><QuestionCopy text={item.prompt}/></h2>}
        <AnswerPhotoStrip photos={answerMedia(item.id).photos} onOpen={photo => window.open(photo.url, '_blank', 'noopener,noreferrer')}/>
        <AnswerSummary body={local.current.answers[item.id]?.text || ''} audio={answerMedia(item.id).audio} previewLength={20000}/>
        {local.current.answers[item.id]?.audioRecords?.length > 0 && <p>録音 {local.current.answers[item.id].audioRecords.length}件</p>}
        {local.current.answers[item.id]?.photoPaths?.length > 0 && <p>写真 {local.current.answers[item.id].photoPaths.length}枚</p>}
        <button type="button" className={secondary} onClick={() => { setIndex(itemIndex); setMode('write'); setScreen('question'); }}>回答を編集する</button>
      </section>)}
      <label className="block text-[1rem]">作品に載せるお名前<input value={responderName} onChange={event => setResponderName(event.target.value)} className="mt-2 min-h-14 w-full rounded-xl border border-white/30 bg-white/[0.06] px-4 text-[1.1rem]"/></label>
      <p className="text-[1rem] leading-[1.8] story-request-muted">お答えいただいた文章・音声・写真は、依頼した方が確認し、選んだ場合にBOOKやWebブックに掲載されます。</p>
      <label className="flex items-start gap-3 text-[1rem] leading-[1.7]"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} className="mt-2 h-5 w-5"/><span>本やWebブックへの掲載について確認しました</span></label>
      {error && <p role="alert" className="text-sm story-request-error">{error}</p>}
      <button type="button" disabled={busy || !consent || !responderName.trim() || !answered} className={primary} onClick={submit}>{busy ? '送信中…' : '回答を送る'}</button>
    </div>}
    {screen === 'done' && <div className="pt-[22dvh] text-center"><Check className="mx-auto story-request-muted" size={32}/><h1 className="mt-7 text-narrative text-[1.55rem]">ありがとうございました</h1><p className="mt-5 text-[1rem] leading-[1.8] story-request-muted">お答えいただいた言葉を、大切に預かりました。</p><a href={siteUrl} target="_blank" rel="noopener noreferrer" className="mt-10 inline-block rounded-xl border border-white/35 px-6 py-4 text-[1rem]">たて糸♾️よこ糸について知る ↗</a></div>}
  </main></div>;
}
