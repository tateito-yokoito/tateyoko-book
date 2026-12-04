import React, { useState } from 'react';
import { BookOpen, ChevronRight, Home, Image, Network, Plus, Settings, Users } from 'lucide-react';
import FamilyAvatar from './FamilyAvatar.jsx';
import './family-place-home.css';

export function familyHomeDisplayGroups(groups) {
  return groups.length === 1 && !groups[0].is_initial
    ? [{ ...groups[0], is_initial: true }]
    : groups;
}

function FamilyPeople({ people, groups, storageKey, onOpenPerson, onManageGroups, picker, onClosePicker }) {
  const [open, setOpen] = useState(() => {
    try { return JSON.parse(localStorage.getItem(storageKey)) || {}; } catch { return {}; }
  });
  const [all, setAll] = useState(false);
  const [query, setQuery] = useState('');
  const byId = new Map(people.map(person => [person.id, person]));
  const assigned = new Set(groups.flatMap(group => group.person_ids));
  const sections = [...groups.map(group => ({
    ...group, people: group.person_ids.map(id => byId.get(id)).filter(Boolean),
  })), { id: 'ungrouped', name: 'グループに未分類', people: people.filter(person => !assigned.has(person.id)), is_initial: !groups.length }];
  const searching = Boolean(picker || all);
  const normalize = value => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  const term = normalize(query);
  const visible = people.filter(person => normalize(person.display_name).includes(term));
  const cards = list => <div className="fp-home-people-list">{list.map(person =>
    <button type="button" className="fp-home-person" key={person.id} onClick={() => onOpenPerson(person.id, picker)}>
      <span className="fp-home-avatar" aria-hidden="true"><FamilyAvatar person={person}/></span>
      <span className="fp-home-person-copy"><strong>{person.display_name}</strong></span>
      <ChevronRight aria-hidden="true"/>
    </button>)}</div>;
  function toggle(id, expanded) {
    setOpen(current => {
      if (current[id] === expanded) return current;
      const next = { ...current, [id]: expanded };
      if (storageKey) try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* usable without persistence */ }
      return next;
    });
  }
  return <>
    <div className="fp-home-people-tools">
      {people.length > 0 && <button type="button" onClick={() => {
        if (picker) onClosePicker();
        setAll(!searching); setQuery('');
      }}>{searching ? 'グループ別表示に戻る' : 'すべての人物を検索'}</button>}
      {onManageGroups && <button type="button" onClick={onManageGroups}>家族グループを管理</button>}
    </div>
    {picker && <p className="fp-home-picker-label" role="status">{picker === 'timeline' ? '年表' : '思い出'}を見たい人物を選ぶ</p>}
    {searching ? <>
      <label className="fp-home-search">名前を検索<input type="search" value={query}
        onChange={event => setQuery(event.target.value)} placeholder="名前を入力"/></label>
      {visible.length ? cards(visible) : <p className="fp-home-people-empty">該当する人物がいません。</p>}
    </> : people.length ? sections.filter(group => group.id !== 'ungrouped' || group.people.length).map(group => {
      const expanded = open[group.id] ?? group.is_initial;
      return <section key={group.id} className="fp-home-group">
        <h3><button type="button" aria-expanded={expanded} onClick={() => toggle(group.id, !expanded)}>
          <ChevronRight aria-hidden="true"/><strong>{group.name}</strong><span>{group.people.length}人</span>
        </button></h3>
        {expanded && (group.people.length ? cards(group.people) : <p className="fp-home-people-empty">表示する人物がいません。</p>)}
      </section>;
    }) : <p className="fp-home-people-empty">まだ家族は登録されていません。</p>}
  </>;
}

export default function FamilyHome({ people = [], groups = [], books = [], selfId, storageKey, onAddPerson, onOpenPerson,
  onTree, onOpenBook, onResumeBook, onSwitchAccount, onSettings, onManageGroups, sampleBookHref = null }) {
  const [picker, setPicker] = useState(null);
  const resumablePeople = new Set(books.map(book => book.personId));
  const producingPeople = people.filter(person => person.book_in_production && !resumablePeople.has(person.id));
  function choosePeople(view) {
    setPicker(view);
    requestAnimationFrame(() => document.getElementById('fp-home-people')?.scrollIntoView({ block: 'start' }));
  }
  return <div className="fp-home-shell">
    <header className="fp-home-header">
      <span className="fp-home-brand"><img src="/brand-logo-symbol.svg" alt=""/>たて糸♾️よこ糸</span>
      {onSettings && <span className="fp-home-header-icons">
        <button type="button" aria-label="設定" onClick={onSettings}><Settings aria-hidden="true"/></button>
      </span>}
    </header>
    <main className="fp-home-main">
      <section className="fp-home-hero" aria-label="家族のチカラは、人生を照らす。">
        <h1>家族のチカラは、<br/>人生を照らす。</h1>
      </section>
      <section className="fp-home-content" aria-label="家族の人生の物語">
        <h2>家族の人生の物語</h2>
        {books.map(book => <button key={book.id} type="button" className="fp-home-book-row"
          onClick={() => onResumeBook(book)}>
          <BookOpen aria-hidden="true"/><span><strong>{book.name}さんのBOOK</strong><small>制作を再開する</small></span><ChevronRight aria-hidden="true"/>
        </button>)}
        {producingPeople.map(person => <button key={person.id} type="button" className="fp-home-book-row"
          onClick={() => onOpenPerson(person.id, 'books')} aria-label={`${person.display_name}さんの本棚を見る（BOOK制作中）`}>
          <BookOpen aria-hidden="true"/><span><strong>{person.display_name}さんのBOOK</strong><small>BOOK制作中</small></span><ChevronRight aria-hidden="true"/>
        </button>)}
        {!books.length && (onOpenBook ? <button type="button" className="fp-home-book-row" onClick={onOpenBook}>
          <BookOpen aria-hidden="true"/><strong>人生のBOOKについて見る</strong><ChevronRight aria-hidden="true"/>
        </button> : !producingPeople.length && !sampleBookHref && <p className="fp-home-people-empty">人物ページから家族の物語を読めます。</p>)}
        {sampleBookHref && <a className="fp-home-book-row" href={sampleBookHref}>
          <BookOpen aria-hidden="true"/><strong>完成BOOKのサンプルを見る</strong><ChevronRight aria-hidden="true"/>
        </a>}
        {!selfId && onAddPerson && <button type="button" className="fp-home-primary" onClick={onAddPerson}><Plus aria-hidden="true"/>自分を登録する</button>}
        <div className="fp-home-shortcuts" aria-label="家族の機能">
          <button type="button" onClick={onTree}><Network aria-hidden="true"/><strong>家系図</strong></button>
          <button type="button" onClick={() => choosePeople('timeline')} disabled={!people.length}><BookOpen aria-hidden="true"/><strong>家族年表</strong></button>
          <button type="button" onClick={() => choosePeople('memories')} disabled={!people.length}><Image aria-hidden="true"/><strong>家族の思い出</strong></button>
        </div>
        <section id="fp-home-people">
          <div className="fp-home-people-heading"><h2>家族の人たち</h2>
            {selfId && onAddPerson && <button type="button" onClick={onAddPerson}><Plus aria-hidden="true"/>家族を追加</button>}
          </div>
          <FamilyPeople key={storageKey} people={people} groups={groups} storageKey={storageKey}
            onOpenPerson={onOpenPerson} onManageGroups={onManageGroups} picker={picker} onClosePicker={() => setPicker(null)}/>
        </section>
        {onSwitchAccount && <button type="button" className="fp-home-switch-account" onClick={onSwitchAccount}>別のアカウントで開く</button>}
      </section>
    </main>
  </div>;
}

export function FamilyHomeNav({ onHome, onStories, onFamily }) {
  return <nav className="fp-home-nav" aria-label="家族の場所">
    <button type="button" className="is-active" onClick={onHome}><Home/>ホーム</button>
    <button type="button" onClick={onStories}><BookOpen/>人生の物語</button>
    <button type="button" onClick={onFamily}><Users/>家族</button>
    <button type="button" disabled><Image/>思い出</button>
  </nav>;
}
