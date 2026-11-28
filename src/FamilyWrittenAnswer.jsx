import React, { useRef, useState } from 'react';
import { AnswerTextCandidate, AnswerTextFields, AnswerTextLayout } from './AnswerTextShared.jsx';
import { AnswerReview } from './AnswerInputUI.jsx';

const MAX_LENGTH = 50000;

export default function FamilyWrittenAnswer({ client, userId, projectId, question, progress, onBack, onSaved }) {
  const key = `tateyoko:family-written-answer:${userId}:${projectId}:${question.user_question_id}`;
  const [body, setBody] = useState(() => {
    try { return sessionStorage.getItem(key) || ''; } catch { return ''; }
  });
  const [review, setReview] = useState(false);
  const [showStyles, setShowStyles] = useState(false);
  const [candidate, setCandidate] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const operation = useRef(false);

  function update(text) {
    setBody(text);
    setError('');
    try {
      if (text) sessionStorage.setItem(key, text);
      else sessionStorage.removeItem(key);
    } catch {
      setError('このタブに下書きを保持できません。保存するまで画面を閉じないでください。');
    }
  }

  async function polish(style) {
    setShowStyles(false);
    if (style === 'clean' || operation.current || !body.trim() || body.length > MAX_LENGTH) return;
    operation.current = true;
    setBusy(true);
    setError('');
    try {
      const { data, error: failure } = await client.functions.invoke('polish-transcript', {
        body: {
          answerId: crypto.randomUUID(), userQuestionId: question.user_question_id,
          bookProjectId: projectId, questionText: question.content, transcriptRaw: body,
        },
      });
      const text = (style === 'essay' ? data?.transcript_essay : data?.transcript_readable)?.trim();
      if (failure || !data?.success || !text) throw new Error();
      setCandidate({ original: body, text });
    } catch {
      setError('文章を整えられませんでした。元の文章は残っています。');
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  async function save() {
    if (operation.current || !body.trim() || body.length > MAX_LENGTH) return;
    operation.current = true;
    setBusy(true);
    setError('');
    try {
      const { data: answerId, error: failure } = await client.rpc('save_supported_story_text', {
        input_book_project_id: projectId, input_user_question_id: question.user_question_id, input_text: body.trim(),
      });
      if (failure || !answerId) throw failure || new Error();
      try { sessionStorage.removeItem(key); } catch { /* The answer is already saved. */ }
      await onSaved(answerId);
    } catch (cause) {
      setError(cause?.code === '23505'
        ? 'この問いにはすでに回答があります。一覧から確認してください。入力した文章はこのタブに残っています。'
        : '保存を完了できませんでした。もう一度お試しください。');
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  const tooLong = body.length > MAX_LENGTH;
  return <AnswerTextLayout question={question} light
    progress={`${progress.currentIndex + 1} / ${progress.total}`} onBack={() => {
      if (operation.current) return;
      if (review) setReview(false);
      else onBack();
    }}>
    {candidate ? <AnswerTextCandidate light candidate={candidate}
      onUse={() => { update(candidate.text); setCandidate(null); }}
      onDiscard={() => setCandidate(null)} />
      : review ? <AnswerReview body={body} showChoices={false} onFinish={save} canFinish={!busy && !tooLong}>
        <button type="button" className="answer-light-secondary" disabled={busy}
          onClick={() => setReview(false)}>文章を編集する</button>
      </AnswerReview>
      : <AnswerTextFields value={body} onChange={update} busy={busy} inputDisabled={busy}
        showStyles={showStyles} onToggleStyles={() => setShowStyles(value => !value)} onPolish={polish}
        saveDisabled={tooLong} saveLabel="回答を確認する" onSave={() => setReview(true)} />}
    {tooLong && <p role="alert">回答は5万文字以内で入力してください。</p>}
    {error && <p role="alert" className="py-3">{error}</p>}
  </AnswerTextLayout>;
}
