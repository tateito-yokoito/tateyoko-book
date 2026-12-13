import React, { createContext, useContext } from 'react';
import { Home } from 'lucide-react';

export const BookQuestionFlow = createContext(false);

export default function QuestionFlowTopBar({ onBack, theme, position, progress, onHome, questionNavigation }) {
  const bookFlow = useContext(BookQuestionFlow);
  const label = theme && position ? `${theme}-${position}` : theme;
  const controlClass = 'min-h-11 whitespace-nowrap text-[0.875rem] text-white/70 disabled:opacity-50';
  return <header className={`question-flow-top-bar grid min-h-11 items-center gap-2 ${questionNavigation
    ? 'grid-cols-[1fr_minmax(0,1.15fr)_1fr]'
    : 'grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)_minmax(0,1fr)]'}`}>
    <div className="min-w-0 justify-self-start">
      {questionNavigation ? questionNavigation.onPrevious && <button type="button"
        className={controlClass} disabled={questionNavigation.disabled} onClick={questionNavigation.onPrevious}>←前の問い</button>
        : onBack && <button type="button" onClick={onBack} className="min-h-11 text-left text-[1rem] text-white/70" aria-label="前の画面へ戻る">←戻る</button>}
    </div>
    <p className="min-w-0 truncate text-center text-[0.875rem] text-[#d6bb86]" title={label || undefined}>{label}</p>
    <div className="min-w-0 justify-self-end">
      {questionNavigation ? questionNavigation.onNext && <button type="button"
        className={controlClass} disabled={questionNavigation.disabled} onClick={questionNavigation.onNext}>{questionNavigation.nextLabel || '次の問い→'}</button>
        : onHome ? <button type="button" onClick={onHome} className="flex min-h-11 min-w-11 items-center justify-end text-white/70" aria-label="ホームへ戻る"><Home size={20} strokeWidth={1.7} /></button>
        : !bookFlow && progress && <span className="whitespace-nowrap text-[1rem] text-white/75">{progress}</span>}
    </div>
  </header>;
}
