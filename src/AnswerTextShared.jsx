import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import QuestionFlowTopBar from './QuestionFlowTopBar.jsx';
import { AnswerBodyEditor } from './AnswerInputUI.jsx';
import { QuestionCopy, QuestionGuidanceLine, questionGuidance } from './QuestionCopy.jsx';

export function AnswerTextLayout({ question, theme, progress, onBack, children, light = false, bookWriting=false }) {
  const guidance = questionGuidance(question);
  const layoutRef = useRef(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    const layout = layoutRef.current;
    if (!viewport || !layout) return;
    const updateViewport = () => {
      layout.style.setProperty('--answer-viewport-height', viewport.scale === 1 ? `${viewport.height}px` : '');
      layout.style.setProperty('--answer-viewport-top', viewport.scale === 1 ? `${viewport.offsetTop}px` : '');
    };
    updateViewport();
    viewport.addEventListener('resize', updateViewport);
    viewport.addEventListener('scroll', updateViewport);
    return () => {
      viewport.removeEventListener('resize', updateViewport);
      viewport.removeEventListener('scroll', updateViewport);
    };
  }, []);
  return createPortal(
    <div ref={layoutRef} className={`answer-text-layout ${bookWriting ? "book-answer-writing" : ""} fixed inset-0 z-[9999] flex flex-col px-5 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] overflow-y-auto ${light ? 'answer-light answer-text-layout--light' : 'bg-slate-950 text-white'}`}>
      <div className="mx-auto w-full max-w-xl flex min-h-0 flex-1 flex-col">
        <div className="answer-text-layout__prompt">
          <QuestionFlowTopBar onBack={onBack} theme={theme || question?.theme_label || question?.chapter_label || ''} progress={progress} />
          <h2 className="answer-text-question mt-7 mb-4 text-center text-[1.3rem] leading-[1.7]"><QuestionCopy text={question?.content || question?.question_text_snapshot} /></h2>
          {guidance.length > 0 && <div className="answer-text-guidance" aria-label="話すヒント">
            {guidance.map(line => <QuestionGuidanceLine key={line} text={line} />)}
          </div>}
        </div>
        {children}
      </div>
    </div>, document.body
  );
}

export function AnswerTextCandidate({ candidate, onUse, onDiscard, light = false }) {
  const [showOriginal, setShowOriginal] = useState(false);
  return <div className={light ? 'answer-text-candidate--light' : ''}>
    <h3 className="text-lg mb-4">整えた文章を確認</h3>
    <div className="rounded-xl bg-[#f5f3ed] p-5 text-[#24302d] whitespace-pre-wrap leading-loose text-lg">{candidate.text}</div>
    <button type="button" onClick={() => setShowOriginal(!showOriginal)} className="py-4 text-white/70 underline">元の文章を{showOriginal ? '閉じる' : '確認する'}</button>
    {showOriginal && <div className="rounded-xl border border-white/20 p-5 whitespace-pre-wrap leading-loose">{candidate.original}</div>}
    <div className="mt-5 space-y-3">
      <button type="button" className="w-full min-h-14 rounded-xl bg-white text-slate-900" onClick={onUse}>この文章を使う</button>
      <button type="button" className="w-full min-h-14 rounded-xl border border-white/30" onClick={onDiscard}>元の文章に戻す</button>
    </div>
    <p className="text-white/50 text-sm mt-4">まだ確定していません。編集画面で「保存する」を押すと反映されます。</p>
  </div>;
}

export function AnswerPolishChoices({ open, onToggle, onPolish, busy = false, disabled = false }) {
  return <div className="answer-polish-choices">
    {open && <AnswerStyleChoices onPolish={onPolish} busy={busy} />}
    <button type="button" onClick={onToggle} disabled={busy || disabled}
      className="answer-polish-choices__toggle min-h-14 rounded-xl border border-white/30 disabled:opacity-40">✦ 整える</button>
  </div>;
}

export function AnswerStyleChoices({ onPolish, busy = false, disabled = false, selectedStyle }) {
  return <div role="group" aria-label="文章の整え方" className="answer-polish-choices__styles">
    {[["clean", "そのまま"], ["narrative", "語り調"], ["essay", "作品調"]].map(([style, label]) =>
      <button key={style} type="button" onClick={() => onPolish(style)} disabled={busy || disabled}
        aria-pressed={selectedStyle ? selectedStyle === style : undefined}
        className="min-h-12 rounded-xl border border-white/30 text-sm disabled:opacity-40">{label}</button>)}
  </div>;
}

export function AnswerTextFields({ value, onChange, busy, status, onSave, onPolish, onDiscard,
  showStyles, onToggleStyles, saveDisabled = false, inputDisabled = false, canPolish = true, beforeActions, children,
  saveLabel = '保存する' }) {
  return <div className="answer-text-fields">
    <div className="flex items-center justify-between gap-3 mb-2 shrink-0">
      <div className="text-white/55 text-xs">{status}</div>
      {children}
    </div>
    <AnswerBodyEditor value={value} onChange={onChange} disabled={inputDisabled}
      className="answer-text-fields__input w-full rounded-xl border border-white/20 bg-[#f5f3ed] p-4 text-[#24302d] text-lg leading-loose" />
    <div className="answer-text-fields__actions pt-3 space-y-2">
      {beforeActions}
      <div className={canPolish ? "grid grid-cols-[1fr_1.25fr] gap-2" : "grid"}>
        {canPolish && <AnswerPolishChoices open={showStyles} onToggle={onToggleStyles}
          onPolish={onPolish} busy={busy} disabled={!value.trim()}/>}
        <button type="button" onClick={onSave} disabled={busy || !value.trim() || saveDisabled}
          className="min-h-14 rounded-xl bg-white text-slate-900 disabled:opacity-40">{busy ? '処理中…' : saveLabel}</button>
      </div>
      {onDiscard && <button type="button" onClick={onDiscard} disabled={busy}
        className="w-full min-h-11 text-white/55 text-sm">保存せず終了</button>}
    </div>
  </div>;
}
