import {StyleSelect,TreeSettings} from './TreeSettings.jsx';
import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Menu, Share2, X } from 'lucide-react';

export default function FamilyTreeMenu({ settings, onSettingChange, onShare }) {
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
          <StyleSelect style={settings.style} change={onSettingChange}/>
          <TreeSettings settings={settings} change={onSettingChange}/>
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
              {settings.showUnion===false ? <li>横二重線　配偶者・パートナー（詳細なし）</li> : <>
                <li>横二重線　婚姻</li><li>横一重線　内縁・事実婚</li>
                <li>斜線　離婚・関係解消</li><li>左｜右　それぞれの婚姻・パートナー順（– は未登録）</li>
              </>}
              <li><span aria-hidden="true" className="ft-legend-parent"/>実親子</li>
              <li><span aria-hidden="true" className="ft-legend-adoptive"/>養親子</li>
              <li>跨ぎ線　交差のみ・つながりなし</li>
            </ul>
          </details>
        </section>
      </div>
    </dialog>
  </>;
}
