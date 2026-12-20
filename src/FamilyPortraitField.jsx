import React, { useId, useRef, useState } from 'react';
import { Ellipsis, Trash2 } from 'lucide-react';
import FamilyAvatar from './FamilyAvatar.jsx';

export default function FamilyPortraitField({
  url, busy, canAdjust, onAdjust, onError, onChoose, onChooseRecord, chooseLabel = '写真を選ぶ',
  person, removal,
}) {
  const [menuOpen,setMenuOpen] = useState(false);
  const [confirming,setConfirming] = useState(null);
  const menuId = useId();
  const questionId = useId();
  const menuButton = useRef(null);
  const removeButton = useRef(null);
  const cancelButton = useRef(null);
  const proposal = confirming?.proposal ?? removal?.proposal;
  const controls = <>
    {(canAdjust || !person) && <button type="button" className="fp-portrait-action" disabled={busy || !canAdjust} onClick={onAdjust}>位置などを調整</button>}
    {onChooseRecord && <button type="button" className="fp-portrait-action" disabled={busy} onClick={onChooseRecord}>記録から選ぶ</button>}
    <label className="fp-portrait-action fp-portrait-choose">{chooseLabel}
      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
        onChange={event => {
          const file = event.target.files?.[0] || null;
          event.target.value = '';
          if (!file) return;
          if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) {
            onError('JPEG・PNG・WebPの画像（20MB以下）を選んでください');
            return;
          }
          onError(''); onChoose(file);
        }}/>
    </label>
  </>;
  return <div className="fp-profile-photo">
    <span>人物写真（任意）</span>
    <div className="fp-profile-photo-controls">
      <span className="fp-profile-photo-picker">
        {url ? <img src={url} alt="選択中の人物写真"/> : person ?
          <FamilyAvatar person={{...person,portrait_url:null}}/> :
          <span className="fp-profile-photo-empty" aria-hidden="true">写真</span>}
      </span>
      <div className="fp-profile-photo-actions">
        {removal ? <button type="button" className="fp-outline fp-portrait-menu-toggle" ref={menuButton}
          aria-label="写真のメニュー" aria-expanded={menuOpen && !confirming} aria-controls={menuId}
          disabled={busy} onClick={() => { setMenuOpen(open=>!open); setConfirming(null); }}>
          <Ellipsis aria-hidden="true"/>
        </button> : controls}
      </div>
    </div>
    {removal && <div id={menuId} className="fp-profile-photo-actions fp-portrait-menu" hidden={!menuOpen || Boolean(confirming)}>
      {controls}
      <button type="button" ref={removeButton} className="fp-portrait-action fp-portrait-remove" disabled={busy}
        onClick={() => { setConfirming(removal); requestAnimationFrame(() => cancelButton.current?.focus()); }}><Trash2 aria-hidden="true"/>
        {proposal ? '写真の削除を提案' : 'プロフィール写真を削除'}
      </button>
    </div>}
    {confirming && <section className="fp-card fp-form fp-portrait-remove-confirm" aria-labelledby={questionId}>
      <h3 id={questionId}>{proposal ? '写真の削除を提案しますか？' : 'プロフィール写真を削除しますか？'}</h3>
      <p>{proposal ? 'ご本人が承認すると、初期のイラストに戻ります。' : 'プロフィールの写真が初期のイラストに戻ります。'}家族の記録にある写真は残ります。</p>
      <div className="fp-portrait-proposal-actions">
        <button type="button" className="fp-outline" ref={cancelButton} disabled={busy}
          onClick={() => { setConfirming(null); requestAnimationFrame(() => removeButton.current?.focus()); }}>キャンセル</button>
        <button type="button" className="fp-primary fp-portrait-remove-submit" disabled={busy}
          onClick={async () => {
            if (await confirming.run()) {
              setConfirming(null);
              setMenuOpen(false);
              requestAnimationFrame(() => menuButton.current?.focus());
            }
          }}>{proposal ? '削除を提案する' : '削除する'}</button>
      </div>
    </section>}
    <small>JPEG・PNG・WebP（20MB以下）。丸のガイドで位置と大きさを調整できます。</small>
  </div>;
}
