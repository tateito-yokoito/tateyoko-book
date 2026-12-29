import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { House } from 'lucide-react';
import { supportRoleLabel } from './lib/supportRole.js';
import './supporter-context.css';

export function bookExitCopy(destination) {
  return destination === '家族アプリ'
    ? { title:'中断して家族アプリへ移動しますか？', detail:'またいつでも戻って来れます。' }
    : { title:'中断してBOOK制作ホームへ移動しますか？', detail:'またここから再開できます。' };
}

export const BookHeaderGuards = createContext(null);

export function useBookHeaderGuards() {
  const guards = useRef(new Set());
  const register = useCallback(check => {
    guards.current.add(check);
    return () => { guards.current.delete(check); };
  }, []);
  const check = () => {
    const states = Array.from(guards.current, guard => guard());
    return states.includes('busy') ? 'busy' : states.includes('unsaved') ? 'unsaved' : null;
  };
  return {register, check};
}

export function useBookHeaderGuard(check) {
  const register = useContext(BookHeaderGuards);
  const currentCheck = useRef(check);
  currentCheck.current = check;
  useEffect(() => register?.(() => currentCheck.current()), [register]);
}

// Shared by the real supporter journey and the read-only customer preview.
export default function SupporterContextFrame({ name, role, children, onReturn, returnDestination = '自分のホーム',
  returnDisabled = false, confirmBeforeReturn = true, guardNavigation = false, checkBeforeReturn,
  embedded = false, headerOnly = false, compactQuestion = false, bookExitConfirmation = false }) {
  const [confirmReturn, setConfirmReturn] = useState(false);
  const [unsavedReturn, setUnsavedReturn] = useState(false);
  const guards = useBookHeaderGuards();
  const storyLabel = `${name || 'ご家族'}の物語`;
  const roleLabel = role==='subject' ? '本人' : role==='studio' ? '制作代行' : supportRoleLabel(role);
  const checkReturn = checkBeforeReturn || guards.check;
  const returnFromHeader = confirmed => {
    const state = guardNavigation || checkBeforeReturn ? checkReturn() : null;
    if (state === 'busy') {
      window.alert('処理が終わってから、もう一度お試しください。');
      return;
    }
    if (!confirmed && (bookExitConfirmation || confirmBeforeReturn || state === 'unsaved')) {
      setUnsavedReturn(state === 'unsaved');
      setConfirmReturn(true);
      return;
    }
    setConfirmReturn(false);
    onReturn?.();
  };
  const copy = bookExitConfirmation ? bookExitCopy(returnDestination) : null;
  const header = <>
    <div className={`family-supporter-context${compactQuestion ? ' family-supporter-context--answer' : ''}`}>
      <div className="family-supporter-context-inner">
        <button type="button" className="family-supporter-context-return"
          onClick={() => returnFromHeader(false)}
          disabled={returnDisabled} aria-label={`${returnDestination}へ戻る`}>
          <House size={16} strokeWidth={1.8} aria-hidden="true"/><span>{returnDestination}へ</span>
        </button>
        <span className="family-supporter-context-name" title={storyLabel}>{storyLabel}</span>
        {roleLabel && <span className="family-supporter-context-badge">{roleLabel}</span>}
      </div>
    </div>
    {confirmReturn && <div className="family-supporter-return-overlay" role="presentation">
      <div className="family-supporter-return-dialog" role="dialog" aria-modal="true" aria-labelledby="supporter-return-title" aria-describedby="supporter-return-description">
        <h2 id="supporter-return-title">{copy?.title || `${returnDestination}へ戻りますか？`}</h2>
        <p id="supporter-return-description">{copy?.detail || (!unsavedReturn && '入力中の内容がある場合は、保存してから戻ってください。')}
          {unsavedReturn && <>{copy && <br/>}保存していない録音や入力内容は、画面を移動すると失われる場合があります。</>}
        </p>
        <button type="button" className="family-supporter-return-stay" autoFocus onClick={() => setConfirmReturn(false)}>{copy ? 'この画面に戻る' : 'この物語にとどまる'}</button>
        <button type="button" className="family-supporter-return-confirm" onClick={() => returnFromHeader(true)}>{copy ? '移動する' : `${returnDestination}へ戻る`}</button>
      </div>
    </div>}
  </>;
  if (headerOnly) return header;
  return <div className={`family-supporter-frame${embedded ? ' family-supporter-frame--embedded' : ''}`}>
    {header}
    {guardNavigation ? <BookHeaderGuards.Provider value={guards.register}>{children}</BookHeaderGuards.Provider> : children}
  </div>;
}
