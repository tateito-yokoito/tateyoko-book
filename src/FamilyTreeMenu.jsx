import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Menu, Share2, X } from 'lucide-react';

export default function FamilyTreeMenu({ style, era, nameMode, showMaiden, onSettingChange, onShare }) {
  const trigger = useRef(null);
  const dialog = useRef(null);
  const [open,setOpen] = useState(false);
  const id = useId();

  const position = () => {
    const anchor = trigger.current.getBoundingClientRect();
    dialog.current.style.setProperty('--ft-menu-top',`${Math.max(8,anchor.bottom+6)}px`);
    dialog.current.style.setProperty('--ft-menu-right',`${Math.max(8,window.innerWidth-anchor.right)}px`);
  };
  useEffect(() => {
    if (!open) return;
    window.addEventListener('resize',position);
    window.addEventListener('scroll',position,true);
    return () => {
      window.removeEventListener('resize',position);
      window.removeEventListener('scroll',position,true);
    };
  },[open]);

  const close = () => dialog.current.close();
  return <>
    <button ref={trigger} type="button" className="ft-menu-trigger" aria-label="家系図メニュー"
      aria-haspopup="dialog" aria-expanded={open} aria-controls={id}
      onClick={() => { position(); dialog.current.showModal(); setOpen(true); }}>
      <Menu aria-hidden="true"/>
    </button>
    <dialog ref={dialog} id={id} className="ft-menu" aria-labelledby={id+'-title'}
      onClose={() => setOpen(false)}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="ft-menu-content">
        <header className="ft-menu-heading">
          <h2 id={id+'-title'}>家系図メニュー</h2>
          <button type="button" aria-label="メニューを閉じる" onClick={close}><X aria-hidden="true"/></button>
        </header>
        <section aria-labelledby={id+'-display'}>
          <h3 id={id+'-display'}>表示設定</h3>
          <label>表示スタイル
            <select value={style || 'photo'} onChange={event => onSettingChange('style',event.target.value)}>
              <option value="photo">写真家系図</option>
              <option value="classic">クラシック家系図</option>
              <option value="formal">正式家系図（縦書き）</option>
            </select>
          </label>
          <label>名前の表示
            <select value={nameMode} onChange={event => onSettingChange('nameMode',event.target.value)}>
              <option value="full">姓名を表示</option>
              <option value="auto">名字を自動省略</option>
              <option value="given">名前のみ</option>
            </select>
          </label>
          <label>旧姓を表示
            <input type="checkbox" role="switch" checked={showMaiden}
              onChange={event => onSettingChange('showMaiden',event.target.checked)}/>
          </label>
          <label>年代表記
            <select value={era || 'gregorian'} onChange={event => onSettingChange('era',event.target.value)}>
              <option value="gregorian">西暦</option>
              <option value="japanese">和暦</option>
            </select>
          </label>
        </section>
        <section aria-labelledby={id+'-share'}>
          <h3 id={id+'-share'}>共有・出力</h3>
          <button type="button" className="ft-menu-row" onClick={() => { close(); onShare(); }}>
            共有・印刷<Share2 aria-hidden="true"/>
          </button>
        </section>
        <section aria-labelledby={id+'-help'}>
          <h3 id={id+'-help'}>ヘルプ</h3>
          <details className="ft-menu-legend">
            <summary className="ft-menu-row">凡例<ChevronDown aria-hidden="true"/></summary>
            <ul>
              <li><span aria-hidden="true" className="ft-legend-spouse"/>夫婦</li>
              <li><span aria-hidden="true" className="ft-legend-parent"/>実親子</li>
              <li><span aria-hidden="true" className="ft-legend-adoptive"/>養親子</li>
            </ul>
          </details>
        </section>
      </div>
    </dialog>
  </>;
}
