import React, { useId,useLayoutEffect,useRef } from 'react';
import { Camera, LockKeyhole, Mic, Pencil } from 'lucide-react';
export { canCompleteSavedAnswer, bookTextSaveState } from './lib/answerSaveState.js';
import './answer-input-ui.css';

// The same presentation is used by BOOK answers and seasonal records. The
// caller owns navigation, persistence, permissions and completion rules.
export function AnswerEntryChoices({ voiceLabel = "声で語る", voiceIcon, onVoice, onWrite, onPhoto, photoDisabled = false }) {
  return <div className="answer-entry-choices" role="group" aria-label="回答方法">
    <button type="button" disabled={!onVoice} onClick={onVoice}>{voiceIcon ?? <Mic aria-hidden="true"/>}{voiceLabel}</button>
    <button type="button" disabled={!onWrite} onClick={onWrite}><Pencil aria-hidden="true"/>書き込む</button>
    {onPhoto && <button type="button" className="answer-entry-choices__photo" disabled={photoDisabled} onClick={onPhoto}>
      <Camera aria-hidden="true"/>写真を添える
    </button>}
  </div>;
}
export function VoiceAnswerOptions({onAppend,onRestart,restartLabel='録音をし直す（保存時に置き換え）'}) {
  return <div className="answer-entry-choices" role="group" aria-label="語り方を選ぶ">
    <button type="button" className="col-span-full" onClick={onAppend}>ここまでの文章や音声に<br/>追加して語り足す</button>
    <button type="button" className="col-span-full answer-entry-choices__restart" onClick={onRestart}>{restartLabel}</button>
  </div>;
}

export function AnswerPhotoStrip({ photos = [], onOpen, onRemove, label = '添えた写真' }) {
  if (!photos.length) return null;
  return <div className="answer-photo-strip" aria-label={label}>
    {photos.map((photo, index) => <span key={photo.id || photo.url || index} className="answer-photo-strip__item">
      <button type="button" onClick={() => onOpen?.(photo, index)} aria-label={`写真 ${index + 1} を見る`}>
        <img src={photo.url} alt="" />
      </button>
      {onRemove && <button type="button" className="answer-photo-strip__remove"
        onClick={() => onRemove(photo, index)} aria-label={`写真 ${index + 1} を外す`}>×</button>}
    </span>)}
  </div>;
}

export function AnswerPrivacyControl({ locked, onChange, disabled = false }) {
  const helpId = useId();
  return <div className="answer-privacy-control">
    <label>
      <LockKeyhole size={18} aria-hidden="true" />
      <span>この語りを家族に共有しない</span>
      <input type="checkbox" checked={locked} disabled={disabled}
        onChange={event => onChange(event.target.checked)}
        aria-describedby={helpId} />
    </label>
    <p id={helpId}>このBOOKの制作管理者・共同管理者は、非公開の語りも確認・編集できます。{locked && 'この語りは完成BOOK・Web BOOKへの収録対象外です。'}</p>
  </div>;
}

export function AnswerReview({ body = '', photos = [], audio = [], onOpenPhoto, onRemovePhoto,
  onVoice, onWrite, onPhoto, photoDisabled, saveState = 'idle', onRetry,
  onFinish, finishLabel = 'この問いを終える', canFinish = false, showChoices = true, beforeFinish, children }) {
  return <div className="answer-review">
    {children}
    <AnswerPhotoStrip photos={photos} onOpen={onOpenPhoto} onRemove={onRemovePhoto} />
    <AnswerSummary body={body} audio={audio} />
    {showChoices && <AnswerEntryChoices onVoice={onVoice} onWrite={onWrite} onPhoto={onPhoto} photoDisabled={photoDisabled} />}
    <AnswerSaveStatus state={saveState} onRetry={onRetry} hasContent={Boolean(body.trim() || photos.length || audio.length)} />
    {beforeFinish}
    <button type="button" className="answer-review__finish" disabled={!canFinish} onClick={onFinish} aria-label={finishLabel}>
      <span style={{ color: '#fff', WebkitTextFillColor: '#fff' }}>{finishLabel}</span>
    </button>
  </div>;
}

export function AnswerSummary({ body = '', audio = [], previewLength = 180 }) {
  if (!body.trim() && audio.length === 0) return null;
  return <div className="answer-review__summary">
      {body.trim() && <p>{body.slice(0, previewLength)}</p>}
      {audio.map((item, index) => <audio key={item.id || index} src={item.url} controls />)}
    </div>;
}

export function AnswerBodyEditor({ id, value, onChange, disabled = false, label = '回答の文章',
  placeholder = 'ここに思い出を書く', className = '' }) {
  const field=useRef(null);
  useLayoutEffect(()=>{
    const element=field.current;
    if(!element?.closest('.book-answer-writing'))return;
    element.style.height='auto';
    element.style.height=element.scrollHeight+2+'px';
  },[value]);
  return <textarea ref={field} id={id} aria-label={label} value={value} disabled={disabled}
    onChange={event => onChange(event.target.value)} placeholder={placeholder}
    className={`answer-body-editor ${className}`} />;
}

export function AnswerSaveStatus({ state = 'idle', onRetry, message, hasContent = true }) {
  const labels = { saving: '保存中…', saved: '保存しました', failed: '保存できていません',
    conflict: '別の変更が見つかりました', device_only: 'この端末に下書きがあります', offline: '通信を確認してください' };
  const label = hasContent ? message || labels[state] || '' : '';
  if (!label) return null;
  return <div className={`answer-save-status answer-save-status--${state}`} role="status">
    <span>{label}</span>
    {state === 'failed' && onRetry && <button type="button" onClick={onRetry}>保存を再試行する</button>}
  </div>;
}
