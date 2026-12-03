import React, { useState } from 'react';
import { House } from 'lucide-react';
import { supportRoleLabel } from './lib/supportRole.js';
import './supporter-context.css';

// Shared by the real supporter journey and the read-only customer preview.
export default function SupporterContextFrame({ name, role, children, onReturn, returnDestination = '自分のホーム', returnDisabled = false, embedded = false, headerOnly = false, compactQuestion = false }) {
  const [confirmReturn, setConfirmReturn] = useState(false);
  const storyLabel = `${name || 'ご家族'}の物語`;
  const roleLabel = supportRoleLabel(role);
  const header = <>
    <div className={`family-supporter-context${compactQuestion ? ' family-supporter-context--answer' : ''}`}>
      <div className="family-supporter-context-inner">
        <button type="button" className="family-supporter-context-return" onClick={() => setConfirmReturn(true)} disabled={returnDisabled} aria-label={`${returnDestination}へ戻る`}>
          <House size={16} strokeWidth={1.8} aria-hidden="true"/><span>{returnDestination}へ</span>
        </button>
        <span className="family-supporter-context-name" title={storyLabel}>{storyLabel}</span>
        {roleLabel && <span className="family-supporter-context-badge">{roleLabel}</span>}
      </div>
    </div>
    {confirmReturn && <div className="family-supporter-return-overlay" role="presentation">
      <div className="family-supporter-return-dialog" role="dialog" aria-modal="true" aria-labelledby="supporter-return-title" aria-describedby="supporter-return-description">
        <h2 id="supporter-return-title">{returnDestination}へ戻りますか？</h2>
        <p id="supporter-return-description">入力中の内容がある場合は、保存してから戻ってください。</p>
        <button type="button" className="family-supporter-return-stay" autoFocus onClick={() => setConfirmReturn(false)}>この物語にとどまる</button>
        <button type="button" className="family-supporter-return-confirm" onClick={() => { setConfirmReturn(false); onReturn?.(); }}>{returnDestination}へ戻る</button>
      </div>
    </div>}
  </>;
  if (headerOnly) return header;
  return <div className={`family-supporter-frame${embedded ? ' family-supporter-frame--embedded' : ''}`}>
    {header}
    {children}
  </div>;
}
