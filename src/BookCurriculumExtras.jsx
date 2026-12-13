import React, { useState } from 'react';
import { ArrowRight, Check, ChevronLeft } from 'lucide-react';
import './theme-more.css';

export default function BookCurriculumExtras({ groups, busy, onBack, onConfirm, onFree }) {
  const [selected, setSelected] = useState([]);
  const options = groups.flatMap(group => group.options);
  const chosen = options.filter(question => selected.includes(question.id));
  return <main className="theme-more">
    <header className="tm-nav">
      <button type="button" onClick={onBack} aria-label="前の画面へ戻る"><ChevronLeft size={20}/></button>
      <span>追加の質問</span>
    </header>
    <div className="tm-scroll">
      <div className="tm-intro"><h1 className="tm-picker-title">もう少し語る</h1>
        <p className="tm-count">語っておきたいことがあれば、自由にお選びください。</p></div>
      {groups.map(({theme, options: questions}) => <details className="tm-group" key={theme.code}>
        <summary>{theme.label}</summary>
        <div className="tm-options">{questions.map(({id,title}) => {
          const checked = selected.includes(id);
          return <label className={`tm-option ${checked ? 'is-selected' : ''}`} key={id}>
            <input type="checkbox" checked={checked}
              onChange={() => setSelected(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids,id])}/>
            <span className="tm-check" aria-hidden="true">{checked && <Check size={15}/>}</span>
            <span className="tm-option-text">{title}</span>
          </label>;
        })}</div>
      </details>)}
      {onFree && <button className="tm-option" type="button" onClick={onFree}>自分で問いを作って語る</button>}
    </div>
    <footer className="tm-footer">
      <p className="tm-count">{chosen.length}問選択中</p>
      <button type="button" className="tm-primary" disabled={!chosen.length || busy}
        onClick={() => onConfirm(chosen)}>選んだ質問へ進む<ArrowRight size={18}/></button>
    </footer>
  </main>;
}
