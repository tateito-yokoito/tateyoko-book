import React from 'react';

export default function FamilyPortraitField({url, busy, canAdjust, onAdjust, onError, onChoose, onChooseRecord, chooseLabel = '写真を選ぶ'}) {
  return (<div className="fp-profile-photo"><span>人物写真（任意）</span>
          <div className="fp-profile-photo-controls">
            <span className="fp-profile-photo-picker">
            {url ? <img
              src={url} alt="選択中の人物写真"/>
              : <span className="fp-profile-photo-empty" aria-hidden="true">写真</span>}
            </span>
            <div className="fp-profile-photo-actions">
              <button type="button" className="fp-portrait-action" disabled={busy || !canAdjust}
                onClick={onAdjust}>位置などを調整</button>
              {onChooseRecord && <button type="button" className="fp-portrait-action"
                disabled={busy} onClick={onChooseRecord}>記録から選ぶ</button>}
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
            </div>
          </div>
          <small>JPEG・PNG・WebP（20MB以下）。丸のガイドで位置と大きさを調整できます。</small>
        </div>
  );
}
