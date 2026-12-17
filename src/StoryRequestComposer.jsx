import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Clipboard } from 'lucide-react';
import { curriculumRequestOptions } from './lib/bookCurriculum.js';
import { THEME_EXTRA_QUESTIONS } from './lib/themeExtras.js';
import { buildStoryRequestQuestionPayload, clearStoryRequestProgress, readStoryRequestProgress, requestMatchesCreatingDraft, storyRequestProgressKey, writeStoryRequestProgress } from './lib/storyRequestComposerProgress.js';
import QuestionFlowTopBar from './QuestionFlowTopBar.jsx';

export async function invokeStoryRequest(client, body) {
  const { data, error } = await client.functions.invoke('story-request', { body });
  if (error || !data?.success) {
    let detail = data;
    if (!detail && error?.context?.json) { try { detail = await error.context.json(); } catch {} }
    const failure = new Error(detail?.error || error?.message || '処理を完了できませんでした');
    failure.conflict = Boolean(detail?.conflict);
    failure.serverDraft = detail?.serverDraft;
    throw failure;
  }
  return data;
}

export const STORY_REQUEST_MESSAGE = `今、「たて糸♾️よこ糸 tateito yokoito」というサービスで、自分の人生を振り返り、思い出や言葉を一冊の本に残そうとしています。
よかったら、聞かせてもらえたら嬉しいです。
声でも文章でも大丈夫です。目安は3分程度ですが、一言でも大歓迎です。`;

function PaperHeartIcon() {
  return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m4 10 17-7-6.8 17-3.1-7L4 10Z"/><path d="m21 3-9.9 10"/>
    <path d="M3 17.5c-1.1-.8-2-1.7-2-2.6 0-.6.4-1 1-1 .5 0 .8.2 1 .6.2-.4.5-.6 1-.6.6 0 1 .4 1 1 0 .9-.9 1.8-2 2.6Z" transform="translate(-0.15 -0.785) scale(1.05)" fill="currentColor" stroke="none"/>
  </svg>;
}

export { PaperHeartIcon };

const quiet = 'min-h-12 w-full rounded-xl border border-white/25 px-4 py-3 text-left text-[1rem] text-white/80';
const primary = 'min-h-14 w-full rounded-xl bg-[#f5f3ed] px-4 py-3 text-[1rem] font-medium text-[#18243a] disabled:opacity-40';

const relationships = [
  ['親', '親（父・母）'], ['配偶者・パートナー', '妻・夫・パートナー'],
  ['子ども', '子ども'], ['祖父母', '祖父母'], ['その他', 'その他'],
];
const inputClass = 'mt-2 w-full rounded-xl border border-white/25 bg-white/[0.06] px-4 py-3 text-[1rem] outline-none';

const unthemed = { code: 'unthemed', label: 'テーマを選ばない' };
const maxQuestions = 3;

export default function StoryRequestComposer({
  client, bookProjectId, initialTheme, themes, questions = [], onBack, onHome, backLabel
}) {
  const progressKey = storyRequestProgressKey(bookProjectId, initialTheme?.code || 'home');
  const [initialProgress] = useState(() => readStoryRequestProgress(progressKey));
  const [step, setStep] = useState(() => ['creating', 'created'].includes(initialProgress?.status) ? 'restoring' : initialProgress?.step || 'recipient');
  const [themeCode, setThemeCode] = useState(initialProgress?.themeCode || initialTheme?.code || unthemed.code);
  const theme = themes.find(item => item.code === themeCode) || unthemed;
  const [selected, setSelected] = useState(initialProgress?.selected || []);
  const [edits, setEdits] = useState(initialProgress?.edits || {});
  const [customQuestions, setCustomQuestions] = useState(initialProgress?.customQuestions || (initialProgress?.custom ? [initialProgress.custom] : []));
  const [recipientName, setRecipientName] = useState(initialProgress?.recipientName || '');
  const [recipientPersonId, setRecipientPersonId] = useState(initialProgress?.recipientPersonId || '');
  const [relationship, setRelationship] = useState(initialProgress?.relationshipCategory
    || (initialProgress?.relationship ? 'その他' : ''));
  const [relationshipDetail, setRelationshipDetail] = useState(initialProgress?.relationshipDetail
    ?? initialProgress?.relationship ?? '');
  const [hints, setHints] = useState(initialProgress?.hints || '');
  const [directory, setDirectory] = useState(null);
  const [directoryError, setDirectoryError] = useState(false);
  const [directoryAttempt, setDirectoryAttempt] = useState(0);
  const [created, setCreated] = useState(null);
  const [message, setMessage] = useState(STORY_REQUEST_MESSAGE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const [copied, setCopied] = useState(false);
  const available = useMemo(() => {
    if (theme.code === unthemed.code) return [];
    const versioned = curriculumRequestOptions(theme?.code, questions);
    if (versioned) return versioned.map(option => ({
      ...option, key: 'extra:' + option.id, answered: false,
    }));
    const existing = questions.filter(q => q.theme_code === theme?.code && q.content && q.user_question_id);
    const usedExtras = new Set(existing.map(q => q.theme_extra_id).filter(Boolean));
    const base = existing.map(q => ({ key: `source:${q.user_question_id}`, text: q.content,
      answered: q.status === 'answered' || Boolean(q.answered_at), kind: 'source', id: q.user_question_id }));
    const extra = (THEME_EXTRA_QUESTIONS[theme?.code] || [])
      .filter(([id]) => !usedExtras.has(id))
      .map(([id, text]) => ({ key: `extra:${id}`, text, answered: false, kind: 'extra', id }));
    return [...base, ...extra];
  }, [questions, theme?.code]);
  const selectedPerson = directory?.recipients.find(person => person.id === recipientPersonId);
  const name = selectedPerson?.name || (!recipientPersonId ? recipientName.trim() : '');
  const resolvedRelationship = selectedPerson?.relationship
    || (relationship === 'その他' ? relationshipDetail.trim() || 'その他' : relationship);
  const recipientReady = Boolean(name && resolvedRelationship);
  const selectedQuestions = selected.map(key => available.find(item => item.key === key)).filter(Boolean);
  const subject = directory?.subjectName?.replace(/さん$/, '');
  const relationshipLabel = `${subject ? subject + 'さん' : 'BOOKの主人公'}から見た関係`;
  const defaultPrompt = item => subject && curriculumRequestOptions(theme.code)
    ? item.text.replaceAll('私たちの', `${subject}さんの`).replace(/私(?=[はがとのをにへ])/g, `${subject}さん`)
    : item.text;
  const count = selectedQuestions.length + customQuestions.filter(text => text.trim()).length;
  const slots = selectedQuestions.length + customQuestions.length;
  const saveEditing = patch => writeStoryRequestProgress(progressKey, {
    status: 'editing', step, themeCode, selected, customQuestions, edits, recipientName, recipientPersonId,
    relationshipCategory: relationship, relationshipDetail, hints, ...patch
  });
  const changeTheme = next => {
    if ((selected.length || customQuestions.some(text => text.trim()))
      && !window.confirm('テーマを変えると、選んだり入力したりした質問が消えます。変更しますか？')) return;
    setThemeCode(next); setSelected([]); setCustomQuestions([]); setEdits({});
    saveEditing({ themeCode: next, selected: [], customQuestions: [], edits: {} });
  };
  const toggle = key => {
    const next = selected.includes(key) ? selected.filter(item => item !== key) : [...selected, key];
    setSelected(next);
    saveEditing({ selected: next });
  };
  const updateCustom = next => {
    setCustomQuestions(next);
    saveEditing({ customQuestions: next });
  };
  useEffect(() => {
    if (step === 'questions' || step === 'recipient') saveEditing();
  }, [progressKey, step]);
  useEffect(() => {
    if (!bookProjectId) return;
    let active = true;
    setDirectoryError(false);
    invokeStoryRequest(client, { action: 'recipients', bookProjectId }).then(result => {
      if (active) setDirectory({ subjectName: result.subjectName, recipients: result.recipients || [] });
    }).catch(() => { if (active) setDirectoryError(true); });
    return () => { active = false; };
  }, [client, bookProjectId, directoryAttempt]);
  useEffect(() => {
    if (step !== 'restoring' || !bookProjectId) return;
    const progress = readStoryRequestProgress(progressKey);
    if (!progress) { setError('保存した依頼を確認できませんでした。'); return; }
    let cancelled = false;
    const restore = async () => {
      setBusy(true); setError('');
      try {
        let requestId = progress.requestId;
        if (progress.status === 'creating') {
          const list = await invokeStoryRequest(client, { action: 'list_owner', bookProjectId });
          const match = (list.requests || []).find(item => item.theme_code === theme?.code
            && !item.revoked_at && requestMatchesCreatingDraft(item, progress));
          if (!match) throw new Error('作成途中の依頼をまだ確認できません。少し待って再確認してください。');
          requestId = match.id;
        }
        const result = await invokeStoryRequest(client, { action: 'owner_preview', requestId });
        if (cancelled) return;
        if (result.request?.book_project_id !== bookProjectId || result.request?.theme_code !== theme?.code || result.request?.revoked_at) {
          throw new Error('この依頼は再表示できません。');
        }
        setRecipientName(result.request.recipient_name || '');
        setRecipientPersonId(result.request.recipient_person_id || '');
        setCreated({ requestId, url: result.url });
        writeStoryRequestProgress(progressKey, { status: 'created', requestId, themeCode });
        setStep('share');
      } catch (caught) {
        if (!cancelled) setError(caught.message || '依頼を確認できませんでした。');
      } finally { if (!cancelled) setBusy(false); }
    };
    void restore();
    return () => { cancelled = true; };
  }, [step, restoreAttempt, progressKey, bookProjectId, themeCode]);
  useEffect(() => {
    if (!created?.requestId) return;
    const key = `story-request-message:${created.requestId}`;
    try { setMessage(localStorage.getItem(key) || STORY_REQUEST_MESSAGE); } catch {}
  }, [created?.requestId]);
  const editMessage = text => {
    setMessage(text);
    try { if (created?.requestId) localStorage.setItem(`story-request-message:${created.requestId}`, text); } catch {}
  };
  const create = async () => {
    if (busy || !recipientReady || count < 1 || count > maxQuestions) return;
    setBusy(true); setError('');
    const creatingProgress = { status: 'creating', step: 'questions', themeCode, selected, customQuestions, edits, hints, recipientPersonId,
      recipientName: name, relationship: resolvedRelationship, relationshipCategory: relationship, relationshipDetail, createStartedAt: new Date().toISOString() };
    writeStoryRequestProgress(progressKey, creatingProgress);
    try {
      const payload = buildStoryRequestQuestionPayload(selected, customQuestions, available, edits);
      const result = await invokeStoryRequest(client, { action: 'create', bookProjectId,
        themeCode: theme.code, recipientName: name, relationship: resolvedRelationship,
        recipientPersonId: recipientPersonId || null, hints: hints.trim(), questions: payload });
      setRecipientName(name);
      writeStoryRequestProgress(progressKey, { status: 'created', requestId: result.requestId, themeCode });
      setCreated(result); setStep('share');
    } catch (caught) { setError(caught.message); setStep('restoring'); setRestoreAttempt(value => value + 1); }
    finally { setBusy(false); }
  };
  const returnFromComposer = () => {
    if (step === 'share') clearStoryRequestProgress(progressKey);
    onBack();
  };
  const startAnotherRecipient = () => {
    setCreated(null);
    setCopied(false);
    setError('');
    setMessage(STORY_REQUEST_MESSAGE);
    setRecipientName('');
    setRecipientPersonId('');
    setRelationship('');
    setRelationshipDetail('');
    setStep('recipient');
    saveEditing({ step: 'recipient', recipientName: '', recipientPersonId: '', relationshipCategory: '', relationshipDetail: '' });
  };
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(`${message.trim()}\n\n【質問を見てみる】\n${created.url}`); setCopied(true); }
    catch { setError('リンクをコピーできませんでした。端末の設定を確認してください。'); }
  };
  const sendLine = () => {
    const text = `${message.trim()}\n\n【質問を見てみる】\n${created.url}`;
    window.open(`https://line.me/R/share?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };
  return <div className="flow-scene-shell fade-enter"><main className="mx-auto w-full max-w-[520px] pb-10 text-white">
    <QuestionFlowTopBar theme={theme.code === unthemed.code ? '' : theme.label} onHome={onHome} onBack={() => {
      if (step === 'questions') { setStep('recipient'); saveEditing({ step: 'recipient' }); }
      else returnFromComposer();
    }} />
    <h1 className="mt-7 text-center text-narrative text-[1.5rem] leading-[1.7]">誰かの記憶も、<br/>この物語に</h1>
    {step === 'restoring' && <div className="mt-10 space-y-5">
      <p role="status" className="text-sm leading-[1.8] text-white/70">{busy ? '作成途中の依頼を確認しています…' : error || '依頼を確認しています…'}</p>
      <button type="button" disabled={busy} className={primary} onClick={() => setRestoreAttempt(value => value + 1)}>もう一度確認する</button>
      {!busy && <button type="button" className={`${quiet} text-center`} onClick={() => {
        if (!window.confirm('依頼がすでに作成されている可能性があります。入力内容からやり直しますか？')) return;
        setStep(readStoryRequestProgress(progressKey)?.step || 'recipient');
      }}>入力内容からやり直す</button>}
    </div>}
    {step === 'recipient' && <div className="mt-9 space-y-5">
      <h2 className="text-[1.05rem]">誰に語りをお願いしますか？</h2>
      <label className="block">送り先
        <select aria-label="送り先" className={inputClass} value={recipientPersonId} onChange={event => {
          setRecipientPersonId(event.target.value);
          saveEditing({ recipientPersonId: event.target.value });
        }}>
          <option className="text-slate-900" value="">それ以外</option>
          {recipientPersonId && !selectedPerson && <option value={recipientPersonId} disabled>{directory ? '選択した人物を確認できません' : '選択した人物を確認中'}</option>}
          {directory?.recipients.length > 0 && <optgroup className="text-slate-900" label="家系図に登録されている人">
            {directory.recipients.map(person => <option key={person.id} value={person.id}>
              {person.name}{person.relationship ? `（${person.relationship}）` : ''}
            </option>)}
          </optgroup>}
        </select>
      </label>
      {directoryError && <p role="status" className="text-sm text-white/75">家系図の人物を読み込めませんでした。 <button type="button" className="underline" onClick={() => setDirectoryAttempt(n => n + 1)}>もう一度試す</button></p>}
      {selectedPerson && <div className="rounded-xl border border-white/20 px-4 py-3">
        <strong>{selectedPerson.name}</strong>
        {selectedPerson.relationship && <p className="mt-1 text-sm text-white/70">{relationshipLabel}　{selectedPerson.relationship}</p>}
      </div>}
      {(!recipientPersonId || selectedPerson && !selectedPerson.relationship) && <>
        <label className="block">{relationshipLabel}（必須）
          <select aria-label={relationshipLabel} className={inputClass} required value={relationship} onChange={event => {
            setRelationship(event.target.value);
            saveEditing({ relationshipCategory: event.target.value });
          }}>
            <option className="text-slate-900" value="">選択してください</option>
            {relationships.map(([value, label]) => <option className="text-slate-900" key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {relationship === 'その他' && <label className="block">関係の補足
          <input className={inputClass} value={relationshipDetail} maxLength={80} placeholder="例　友人、恩師、仕事仲間" onChange={event => {
            setRelationshipDetail(event.target.value);
            saveEditing({ relationshipDetail: event.target.value });
          }}/>
        </label>}
      </>}
      {!recipientPersonId && <label className="block">相手のお名前（必須）
        <input className={inputClass} required value={recipientName} maxLength={80} placeholder="例　山田 花子" onChange={event => {
          setRecipientName(event.target.value);
          saveEditing({ recipientName: event.target.value });
        }}/>
      </label>}
      <button type="button" disabled={!recipientReady} className={primary}
        onClick={() => { setStep('questions'); saveEditing({ step: 'questions' }); }}>質問を選ぶ <ArrowRight className="inline" size={18}/></button>
    </div>}
    {step === 'questions' && <div className="mt-9 space-y-5">
      <h2 className="text-[1.05rem]">どんなことを聞きますか？</h2>
      {name && <p className="text-sm text-white/75">{name}さん · {resolvedRelationship}</p>}
      <label className="block">テーマ
        <select aria-label="テーマ" className={inputClass} value={theme.code} onChange={event => changeTheme(event.target.value)}>
          {[unthemed, ...themes].map(item => <option key={item.code} value={item.code} className="text-slate-900">{item.label}</option>)}
        </select>
      </label>
      <p className="text-sm leading-relaxed text-white/70">質問は1つで十分です。必要に応じて3つまで追加できます。</p>
      {available.length > 0 && <div className="space-y-2">{available.map(item => <button type="button" key={item.key} aria-pressed={selected.includes(item.key)}
        disabled={slots >= maxQuestions && !selected.includes(item.key)} onClick={() => toggle(item.key)}
        className={`${quiet} flex items-start gap-3 disabled:opacity-45 ${selected.includes(item.key) ? 'border-[#d6bb86] bg-[#d6bb86]/10' : ''}`}>
        <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-white/50">{selected.includes(item.key) && <Check size={14}/>}</span>
        <span>{item.title || item.text}</span>
      </button>)}</div>}
      {selectedQuestions.map((item, index) => <label key={item.key} className="block">{selectedQuestions.length === 1 ? '聞きたい問い' : `聞きたい問い ${index + 1}`}
        <textarea className={inputClass} value={edits[item.key] ?? defaultPrompt(item)} maxLength={500} rows={3}
          onChange={event => {
            const next = { ...edits, [item.key]: event.target.value };
            setEdits(next); saveEditing({ edits: next });
          }}/>
      </label>)}
      {customQuestions.map((text, index) => <div key={index}>
        <label className="block">{customQuestions.length === 1 ? '自由に書く質問' : `自由に書く質問 ${index + 1}`}
          <textarea className={inputClass} value={text} onChange={event => updateCustom(customQuestions.map((value, i) => i === index ? event.target.value : value))}
            maxLength={500} rows={3} placeholder="相手に聞いてみたいことを書く"/>
        </label>
        <button type="button" className="min-h-11 text-sm underline" onClick={() => updateCustom(customQuestions.filter((_, i) => i !== index))}>
          {customQuestions.length === 1 ? '自由に書く質問を外す' : `自由に書く質問 ${index + 1} を外す`}
        </button>
      </div>)}
      {slots < maxQuestions && <button type="button" className={quiet} onClick={() => updateCustom([...customQuestions, ''])}>自分で質問をつくる</button>}
      <label className="block">例えば、こんなこと
        <textarea aria-label="例えば、こんなこと" className={inputClass} value={hints} onChange={event => { setHints(event.target.value); saveEditing({ hints: event.target.value }); }}
          maxLength={250} rows={2} placeholder="人柄や当時の思い出など"/>
      </label>
      <p className="text-sm text-white/75">目安：3分程度（一言でも大歓迎です）</p>
      {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
      <button type="button" disabled={busy || !recipientReady || !count || count > maxQuestions || selectedQuestions.some(item => edits[item.key]?.trim() === '') || customQuestions.some(text => !text.trim())}
        className={primary} onClick={create}>{busy ? 'リンクを作っています…' : '依頼内容を確認してリンクを作る'}</button>
    </div>}
    {step === 'share' && created && <div className="mt-9 space-y-5">
      <h2 className="text-[1.15rem]">{recipientName}さんへのメッセージ</h2>
      <textarea value={message} onChange={event => editMessage(event.target.value)} rows={9} className="w-full rounded-xl border border-[#d6bb86]/30 bg-[#f5f3ed] px-4 py-4 text-[1rem] leading-[1.7] text-[#18243a] outline-none"/>
      <button type="button" className="text-sm text-white/65 underline" onClick={() => editMessage(STORY_REQUEST_MESSAGE)}>雛形に戻す</button>
      <div className="rounded-xl border border-white/20 px-4 py-4 text-sm leading-[1.7] text-white/75">【質問を見てみる】<br/><span className="break-all">{created.url}</span></div>
      <p className="text-sm text-white/70">メッセージと質問へのリンクを、LINEで送れます。</p>
      <button type="button" className={primary} onClick={sendLine}><PaperHeartIcon/> LINEで送る</button>
      <button type="button" className={`${quiet} text-center`} onClick={copyLink}><Clipboard className="inline" size={19}/> {copied ? 'コピーしました' : 'メッセージとリンクをコピー'}</button>
      {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
      <p className="text-sm leading-[1.8] text-white/55">リンクを開いた人が回答できます。送り先を確認してから共有してください。共有をやめても、あとから同じ依頼リンクを送れます。</p>
      <p className="text-sm leading-[1.8] text-white/55">リンクは、宛先の方以外に共有しないでください。</p>
      {count > 0 && <button type="button" className={quiet}
        onClick={startAnotherRecipient}>同じ質問を別の方に送る</button>}
      <button type="button" className="min-h-11 w-full text-center text-sm text-white/70 underline underline-offset-4" onClick={returnFromComposer}>{backLabel}</button>
    </div>}
  </main></div>;
}
