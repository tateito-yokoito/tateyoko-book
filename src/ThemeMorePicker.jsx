import React from 'react';
import { ChevronLeft, ArrowRight, Check } from 'lucide-react';
import { selectedMoreOptions } from './lib/themeMore.js';
import './theme-more.css';

export default function ThemeMorePicker({ theme, options = [], selectedIds = [], onSelectionChange, onBack, onConfirm, request = false, selectionLimit = Infinity }) {
  const selected = selectedMoreOptions(options, selectedIds);
  const toggle = id => {
    if (selectedIds.includes(id)) onSelectionChange(selectedIds.filter(item => item !== id));
    else if (selectedIds.length < selectionLimit) onSelectionChange([...selectedIds, id]);
  };
  const backLabel = onConfirm ? '年輪へ戻る' : 'テーマ終了へ戻る';
  const confirmLabel = request ? '送り先を選ぶ'
    : onConfirm ? '選んだ質問に答える' : `${selected.length}件選んで戻る`;
  return <main className="theme-more">
    <header className="tm-nav"><button type="button" onClick={onBack} aria-label={onConfirm ? backLabel : 'テーマ完了に戻る'}><ChevronLeft size={20}/></button><span>{theme?.label || '幼い頃'} · {request ? '質問を送る' : '問いを追加'}</span></header>
    <div className="tm-scroll">
      <div className="tm-intro"><h1 className="tm-picker-title">{request ? '送りたい質問を選ぶ' : '追加の質問を選んでください。'}</h1>{!onConfirm && <p className="tm-count">ホームからも追加できます。</p>}</div>
      {[['skipped', 'スキップした質問'], ['extra', '追加の質問'], ['free', '問いにとらわれず']].map(([kind, title]) => {
        const items = options.filter(option => option.kind === kind);
        if (theme && !items.length) return null;
        return <fieldset key={kind} className="tm-group"><legend>{title}</legend>
          {!items.length && <p className="tm-empty">{kind === 'skipped' ? 'スキップした質問はありません。' : '用意した追加の質問は、すべて語りました。'}</p>}
          <div className="tm-options">{items.map(option => <label className={`tm-option ${selectedIds.includes(option.id) ? 'is-selected' : ''}`} key={option.id}>
            <input type="checkbox" checked={selectedIds.includes(option.id)} onChange={() => toggle(option.id)}/>
            <span className="tm-check" aria-hidden="true">{selectedIds.includes(option.id) && <Check size={15}/>}</span>
            <span><span className="tm-option-text">{option.title || option.text}</span>{option.description && <span className="tm-description">{option.description}</span>}</span>
          </label>)}</div></fieldset>;
      })}
    </div>
    <footer className="tm-footer">
      <p className="tm-count">{onConfirm ? `${selected.length}問選択中` : theme ? `${selected.length}問選択中。選んだ後、テーマ終了画面から回答できます。` : 'あとからでも追加できます。'}</p>
      <button type="button" className="tm-primary" disabled={!selected.length} onClick={onConfirm ? () => onConfirm(selected) : onBack}>{confirmLabel}<ArrowRight size={18}/></button>
      <button type="button" className="tm-secondary tm-next" onClick={onBack}>{backLabel}<ArrowRight size={18}/></button>
    </footer>
  </main>;
}

export function ThemeMoreComplete({ onMore, onContinue, onHome }) {
  return <main className="theme-more tm-complete"><p className="tm-eyebrow">テーマ 1 / 9</p>
    <h1>「幼い頃」を<br/>終えました</h1>
    <div className="tm-divider" aria-hidden="true">✧</div>
    <button className="tm-primary" onClick={onContinue}>次のテーマへ進む<ArrowRight size={18}/></button>
    <p className="tm-add-guidance">このテーマで問いを追加して答えることもできます。</p>
    <button className="tm-secondary tm-next" onClick={onMore}>問いの追加<ArrowRight size={18}/></button>
    <p className="tm-count tm-after-add">あとからでも追加できます。</p>
    <button className="tm-tertiary" onClick={onHome}>今日はここまで</button>
  </main>;
}
