import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { polishBookText } from './lib/polishBookText.js';
import { STORY_PHOTO_LIMIT } from './lib/storyPhotoLimit.js';
import { AnswerTextDraft } from './lib/answerTextDraft.js';
import { AnswerTextCandidate, AnswerTextFields, AnswerTextLayout } from './AnswerTextShared.jsx';
import { AnswerPhotoStrip, AnswerReview, AnswerSaveStatus, bookTextSaveState, canCompleteSavedAnswer } from './AnswerInputUI.jsx';
import { useBookHeaderGuard } from './SupporterContextFrame.jsx';

const trialStatusLabels = {
  unknown: '下書きを確認中', saved: '保存済み', device_only: '端末に保存・同期待ち',
  offline: 'オフライン・端末に保存', discard_pending: '破棄済み・同期待ち',
  discarded: '下書きを破棄済み', conflict: '下書きの確認が必要',
};

export default function WrittenAnswerEditor({ userId, projectId, question,
  answer = null, client, onClose, onSaved, onVoice, onPhoto, photos = [], photoSaveState = 'idle',
  onPhotoRetry, progressLabel = '', themeLabel = '', lightMode = false, privacyChoice = null, sharedPersistence = null, inline = false, inlineBackRef }) {
  const initialText = answer?.transcript_edited || answer?.transcript_readable
    || answer?.transcript_clean || answer?.transcript_raw || answer?.snippet || '';
  const sharedKey=sharedPersistence ? `tateyoko:family-written-answer:${userId}:${projectId}:${question.user_question_id}${answer ? ':'+answer.id+':'+(answer.text_revision || 0) : ''}` : null;
  const [localBody,setLocalBody]=useState(()=>{
    try{return sharedKey ? sessionStorage.getItem(sharedKey) ?? initialText ?? '' : '';}catch{return '';}
  });
  const [snapshot, setSnapshot] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [candidate, setCandidate] = useState(null);
  const [showStyles, setShowStyles] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [versions, setVersions] = useState(null);
  const [restoreReason, setRestoreReason] = useState(false);
  const [review, setReview] = useState(false);
  const controller = useRef(null);
  const [inlineSlot,setInlineSlot] = useState(null);
  useLayoutEffect(() => {
    setInlineSlot(inline ? document.getElementById('book-saved-text-editor') : null);
  }, [inline, question?.user_question_id]);


  useEffect(() => {
    if (sharedKey || !userId || !projectId || !question?.sequence_order) return;
    const draft = new AnswerTextDraft({
      client, storage: window.localStorage, userId, projectId,
      sequenceOrder: Number(question.sequence_order), initialText,
      initialTextRevision: Number(answer?.text_revision || 0),
      onChange: next => {
        setSnapshot(next);
      },
    });
    controller.current = draft;
    setSnapshot(draft.snapshot());
    void draft.open().catch(() => setError('下書きの確認に失敗しました。この端末の文章は残っています。'));
    const onOnline = () => {
      if (draft.record.state === 'discard_pending') void draft.retryDiscard();
      else void draft.flush().catch(() => {});
    };
    window.addEventListener('online', onOnline);
    return () => {
      draft.dispose();
      window.removeEventListener('online', onOnline);
    };
  }, [userId, projectId, question?.sequence_order, answer?.id, sharedKey]);

  const draft = controller.current;
  const body = sharedKey ? localBody : snapshot?.state === 'active' ? snapshot.body || '' : '';
  const changed = body !== initialText;
  useBookHeaderGuard(() => busy ? 'busy' : changed ? 'unsaved' : null);
  const light = lightMode || question?.onboarding_group !== 'trial_experience';
  const saveState = sharedKey ? 'device_only' : bookTextSaveState(snapshot);
  const leave = async (destination = onClose) => {
    if (draft?.record.state === 'active' && draft.record.dirty) {
      try {
        const result = await draft.flush();
        if (result.dirty || bookTextSaveState(result) !== 'saved') {
          setError('下書きを保存できませんでした。再試行してから画面を移動してください。');
          return;
        }
      } catch {
        setError('下書きを保存できませんでした。再試行してから画面を移動してください。');
        return;
      }
    }
    destination?.();
  };

  const edit = value => {
    try {
      setReview(false);
      if(sharedKey){
        setLocalBody(value);
        sessionStorage.setItem(sharedKey,value);
      }else draft.change(value);
      setError('');
    } catch (cause) {
      setError(cause?.message || '端末に下書きを保存できません。画面を閉じずに確認してください。');
    }
  };

  const reviewDraft = async () => {
    if (!body.trim() || busy) return;
    if(sharedKey){
      if(body.length>50000){setError('回答は5万文字以内で入力してください。');return;}
      setReview(true);return;
    }
    if(!draft)return;
    try {
      setBusy(true); setError('');
      const result = await draft.flush();
      if (!canCompleteSavedAnswer({hasContent: Boolean(result.body?.trim()),
        saveState: bookTextSaveState(result), dirty: result.dirty})) {
        throw new Error('下書きの保存を確認できませんでした。再試行してください。');
      }
      setReview(true);
    } catch (cause) {
      setError(cause?.message || '下書きを保存できませんでした。');
    } finally { setBusy(false); }
  };
  const continueWithVoice = async () => {
    if (!draft || busy || !body.trim()) return;
    try {
      setBusy(true); setError('');
      const result = await draft.flush();
      if (!canCompleteSavedAnswer({ hasContent: Boolean(result.body?.trim()),
        saveState: bookTextSaveState(result), dirty: result.dirty })) {
        throw new Error('文章の保存を確認できませんでした。再試行してください。');
      }
      onVoice?.({ body: result.body, deviceId: result.deviceId,
        generation: result.generation, editNumber: result.editNumber });
    } catch (cause) { setError(cause?.message || '文章を保存できませんでした。'); }
    finally { setBusy(false); }
  };

  const save = async () => {
    if (!body.trim() || busy) return;
    if (body.length>50000) {setError('回答は5万文字以内で入力してください。');return;}
    try {
      setBusy(true); setError('');
      if(sharedKey){
        const {data,error:failure}=await sharedPersistence.save(body.trim());
        if(failure || !data){
          if(['23505','40001'].includes(failure?.code))await sharedPersistence.refresh?.();
          throw Error('回答を確定できませんでした。下書きはこのタブに残っています。');
        }
        sessionStorage.removeItem(sharedKey);
        await onSaved?.(data);return;
      }
      if (!snapshot?.dirty && !changed && photos.length === 0) { await leave(); return; }
      if (snapshot?.editNumber === 0) draft.change(body);
      const result = await draft.save(restoreReason ? 'restore' : answer ? 'edit' : 'initial',
        photos.map(photo => photo.id), privacyChoice === true);
      // The controller retains any input made after the save request began.
      if (draft.record.dirty) {
        setError('保存中に書き足した文章が下書きとして残っています。もう一度保存してください。');
        return;
      }
      await onSaved?.(result);
    } catch (cause) {
      setError(cause?.message || '保存できませんでした。下書きは残っています。');
    } finally { setBusy(false); }
  };

  const discard = async () => {
    if (busy) return;
    try {
      setBusy(true);
      if(sharedKey){sessionStorage.removeItem(sharedKey);onClose();return;}
      await draft.discard();
      if (!draft.conflict) onClose();
    } catch (cause) {
      setError(cause?.message || '破棄の通知を端末に保存できません。');
    } finally { setBusy(false); }
  };

  const polish = async style => {
    if (!body.trim() || busy) return;
    if (style === 'clean') { setShowStyles(false); setCandidate(null); return; }
    const source = body;
    try {
      setBusy(true); setError('');
      const text = sharedPersistence?.polish ? await sharedPersistence.polish(source) :
        await polishBookText(client, projectId, question, source, Boolean(sharedPersistence), style);
      if (draft && draft.record.body !== source) throw Error('文章が変更されました。もう一度整えてください。');
      setCandidate({ original: source, text });
      setShowStyles(false);
    } catch (cause) {
      setError(cause?.message || '文章を整えられませんでした。下書きは残っています。');
    } finally { setBusy(false); }
  };

  const choose = async choice => {
    try {
      setBusy(true); setError('');
      const result = await draft.resolveConflict(choice);
      if (result.remoteStatus === 'discarded') onClose();
    } catch (cause) {
      setError(cause?.message || '下書きを選べませんでした。');
    } finally { setBusy(false); }
  };

  const loadVersions = async () => {
    if (!answer?.id) return;
    if (versions) { setVersions(null); return; }
    const { data, error: queryError } = await client.from('answer_text_versions')
      .select('id,text_revision,body,reason,created_at')
      .eq('answer_id', answer.id).order('text_revision', { ascending: false }).limit(20);
    if (queryError) setError('文章の履歴を読み込めませんでした。');
    else setVersions(data || []);
  };

  useLayoutEffect(() => {
    if (!inlineBackRef) return;
    inlineBackRef.current = () => {
      if (busy) return;
      if (candidate) setCandidate(null);
      else if (review) setReview(false);
      else void leave();
    };
    return () => { inlineBackRef.current = null; };
  });
  if (!userId || !projectId || !question?.sequence_order) return null;

  const photoDisabled=busy || photos.length>=STORY_PHOTO_LIMIT || ['loading','saving','failed'].includes(photoSaveState);
  if (inline && !snapshot?.conflict) {
    if (!inlineSlot) return null;
    return createPortal(<div className="book-answer-writing inline-story-editor">
      {candidate ? <>
        <div className="book-answer-content">
          <div className="book-answer-copy">{candidate.original}</div>
        </div>
        <AnswerTextCandidate light candidate={candidate}
          onUse={()=>{edit(candidate.text);setCandidate(null);}} onDiscard={()=>setCandidate(null)}/>
      </> :
        <AnswerTextFields boxBody value={body} onChange={edit} busy={busy} inputDisabled={busy || (!sharedKey && !snapshot)}
          onToggleStyles={()=>polish('narrative')} onSave={()=>{
            if (!answer || window.confirm('編集した内容に置き換えますか？')) void save();
          }}
          saveDisabled={['loading','saving','failed'].includes(photoSaveState) || (!sharedKey && !snapshot)}
          beforeActions={photoSaveState==='failed' && <AnswerSaveStatus state="failed" onRetry={onPhotoRetry}/>}
          saveLabel={answer ? '保存' : '回答を保存する'} status={changed && (sharedKey ? 'この端末に下書き保存済み' : trialStatusLabels[snapshot?.remoteStatus])} />}
      {!candidate && <button type="button" className="voice-review-secondary w-full mt-2 min-h-11 rounded-xl border border-current"
        disabled={busy || (!sharedKey && !snapshot)} onClick={()=>{
          if(window.confirm('今回の編集を取り消して、元の文章に戻りますか？')) void discard();
        }}>
        元の文章に戻す
      </button>}
      {!inlineBackRef && <button type="button" disabled={busy} onClick={()=>void leave()} className="min-h-11 underline">戻る</button>}
      {error && <p role="alert">{error}</p>}
    </div>,inlineSlot);
  }
  return <AnswerTextLayout bookWriting question={question} theme={themeLabel} progress={progressLabel} onBack={() => review ? setReview(false) : void leave()}
    light={light}>
        {light && review && !snapshot?.conflict ? <AnswerReview finishLabel={answer ? '更新する' : '保存する'} body={body} photos={photos}
          saveState={photoSaveState === 'failed' ? 'failed' : saveState}
          onVoice={onVoice && !answer ? continueWithVoice : null} onWrite={() => setReview(false)}
          onPhoto={onPhoto ? () => void leave(onPhoto) : null}
          photoDisabled={photoDisabled}
          onRetry={photoSaveState === 'failed' ? onPhotoRetry : () => void draft?.flush().catch(() => {})}
          onFinish={save} canFinish={canCompleteSavedAnswer({hasContent: Boolean(body.trim()),
            saveState:sharedKey ? 'saved' : saveState, pendingMedia: photoSaveState === 'saving' || photoSaveState === 'failed' ? 1 : 0,
            dirty: snapshot?.dirty, busy})} /> :
        snapshot?.conflict ? <>
          <h3 className="text-lg mb-2">{snapshot.conflict.kind === 'answer' ? '確定した文章が更新されています' : '下書きが2つあります'}</h3>
          <p className="text-white/60 text-sm leading-relaxed mb-4">文章を見比べて、編集を続ける方を選んでください。選択だけでは本の文章は更新されません。</p>
          <div className="space-y-3">
            <div className="rounded-xl border border-white/20 p-4 whitespace-pre-wrap"><span className="text-amber-200 text-sm">この端末</span><p>{snapshot.state === 'discard_pending' ? '下書きは破棄済み' : body}</p></div>
            <div className="rounded-xl border border-white/20 p-4 whitespace-pre-wrap"><span className="text-amber-200 text-sm">{snapshot.conflict.kind === 'answer' ? '現在の確定文章' : '別の端末'}</span><p>{snapshot.conflict.state === 'discarded' ? '下書きは破棄済み' : snapshot.conflict.body}</p></div>
            <button type="button" onClick={() => choose('local')} disabled={busy} className="w-full min-h-14 rounded-xl bg-white text-slate-900">{snapshot.state === 'discard_pending' ? '下書きを破棄する' : 'この端末の文章で続ける'}</button>
            <button type="button" onClick={() => choose('remote')} disabled={busy} className="w-full min-h-14 rounded-xl border border-white/30">{snapshot.conflict.state === 'discarded' ? '別の端末の破棄を反映する' : snapshot.conflict.kind === 'answer' ? '現在の確定文章で続ける' : '別の端末の文章を残す'}</button>
          </div>
        </> : candidate ? <AnswerTextCandidate candidate={candidate}
          onUse={() => { edit(candidate.text); setCandidate(null); }}
          onDiscard={() => setCandidate(null)} /> : <AnswerTextFields
          value={body} onChange={edit} busy={busy}
          status={light ? <AnswerSaveStatus state={saveState} hasContent={Boolean(body.trim())}
            onRetry={saveState === 'failed' ? () => void draft.flush().catch(() => {}) : null} />
            : trialStatusLabels[snapshot?.remoteStatus || 'unknown']}
          showStyles={showStyles} onToggleStyles={() => void polish('narrative')}
          onPolish={style => void polish(style)} onSave={light ? reviewDraft : save}
          saveLabel={answer ? '更新' : '保存する'}
          onDiscard={() => changed ? setConfirmDiscard(true) : discard()}
          beforeActions={<>{light && onPhoto && <button type="button" className="answer-light-secondary min-h-11" disabled={photoDisabled}
              onClick={() => void leave(onPhoto)}>写真を添える</button>}
            <AnswerPhotoStrip photos={photos} onOpen={photo => window.open(photo.url, '_blank', 'noopener,noreferrer')} />
            {photoSaveState === 'failed' && <AnswerSaveStatus state="failed" onRetry={onPhotoRetry} />}
            {versions && <div className="space-y-3 rounded-xl border border-white/20 p-4">
              <h3 className="text-white/80">文章の履歴</h3>
              {versions.length === 0 && <p className="text-white/50">以前の文章はありません。</p>}
              {versions.map(version => <div key={version.id} className="border-t border-white/15 pt-3">
                <p className="text-white/45 text-sm">{new Date(version.created_at).toLocaleString('ja-JP')}</p>
                <p className="whitespace-pre-wrap line-clamp-4 leading-relaxed my-2">{version.body}</p>
                <button type="button" className="text-amber-200 underline" onClick={() => {
                  edit(version.body);
                  setRestoreReason(true);
                  setVersions(null);
                }}>この文章を編集欄に入れる</button>
              </div>)}
            </div>}</>}>
          {answer?.id && <button type="button" onClick={loadVersions} disabled={busy}
            className="min-h-10 text-white/60 text-sm underline">履歴</button>}
        </AnswerTextFields>}

        {confirmDiscard && <div role="dialog" aria-modal="true" className="fixed inset-0 z-[10000] flex items-end justify-center bg-black/70 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-[#1b2638] p-6">
            <p className="leading-loose mb-6">編集中の文章を破棄して終了しますか？ 破棄すると、編集前の文章に戻ります。</p>
            <button type="button" onClick={() => setConfirmDiscard(false)} className="w-full min-h-14 rounded-xl bg-white text-slate-900">編集を続ける</button>
            <button type="button" onClick={discard} className="w-full min-h-14 mt-3">破棄して終了</button>
          </div>
        </div>}
        {error && <p role="alert" className="text-amber-200 py-3">{error}</p>}
    </AnswerTextLayout>;
}
