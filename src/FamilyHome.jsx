import React, { useState } from 'react';
import { BookOpen, ChevronRight, Home, Image, Plus, Settings, Users } from 'lucide-react';
import FamilyHomeGrowth from './FamilyHomeGrowth.jsx';
import FamilyAvatar from './FamilyAvatar.jsx';
import './family-place-home.css';
import './family-place-home-desktop.css';

export function familyHomeDisplayGroups(groups) {
  return groups.length === 1 && !groups[0].is_initial
    ? [{ ...groups[0], is_initial: true }]
    : groups;
}

function FamilyPeople({ people, groups, storageKey, onOpenPerson, onManageGroups, initialOpenGroup }) {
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
  const normalize = value => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  const term = normalize(query);
  const visible = people.filter(person => normalize(person.display_name).includes(term));
  const cards = list => <div className="fp-home-people-list">{list.map(person =>
    <button type="button" className="fp-home-person" key={person.id} onClick={() => onOpenPerson(person.id)}>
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
        setAll(!all); setQuery('');
      }}>{all ? 'グループ別表示に戻る' : 'すべての人物を検索'}</button>}
      {onManageGroups && <button type="button" onClick={onManageGroups}>家族グループを管理</button>}
    </div>
    {all ? <>
      <label className="fp-home-search">名前を検索<input type="search" value={query}
        onChange={event => setQuery(event.target.value)} placeholder="名前を入力"/></label>
      {visible.length ? cards(visible) : <p className="fp-home-people-empty">該当する人物がいません。</p>}
    </> : people.length ? sections.filter(group => group.id !== 'ungrouped' || group.people.length).map(group => {
      const expanded = open[group.id] ?? (group.id === initialOpenGroup);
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
  onTree, onOpenBook, onResumeBook, onSwitchAccount, onSettings, onManageGroups, onPickRecords, onParticipants, sampleBookHref = null, desktopSampleBookHref = null, growth = null, navigation = null, accountName = null, initialOpenGroup = null, loading = false }) {
  const resumablePeople = new Set(books.map(book => book.personId));
  const producingPeople = growth ? [] : people.filter(person =>
    person.book_in_production && !resumablePeople.has(person.id));
  const treeIllustration = <span className="mobile-tree-visual" aria-hidden="true">
    <svg viewBox="0 0 78 56"><path d="M19 23V28H59V23M39 28V33" fill="none" stroke="#8fa886" strokeWidth="1.5" strokeLinecap="round"/></svg>
    <span className="mobile-tree-person first"><FamilyAvatar person={{gender:'male',birth_year:1950}}/></span>
    <span className="mobile-tree-person second"><FamilyAvatar person={{gender:'female',birth_year:1953}}/></span>
    <span className="mobile-tree-person third"><FamilyAvatar person={{gender:'male',birth_year:1981}}/></span>
  </span>;
  const peopleSection = <section id="fp-home-people">
          <div className="fp-home-people-heading"><h2>家族の人たち</h2>
            {selfId && onAddPerson && <button type="button" onClick={onAddPerson}><Plus aria-hidden="true"/>家族を追加</button>}
          </div>
          <FamilyPeople key={storageKey} people={people} groups={groups} storageKey={storageKey} initialOpenGroup={initialOpenGroup}
            onOpenPerson={onOpenPerson} onManageGroups={onManageGroups}/>
        </section>;
  return <div className="fp-home-shell fp-home-growth-v5">
    <header className="fp-home-header">
      <button className="fp-home-brand" type="button" aria-label="たて糸♾️よこ糸 公式サイト" onClick={() => {
        if (window.confirm('たて糸♾️よこ糸の公式サイトへ移動しますか？')) {
          window.location.assign('https://www.tateito-yokoito.jp/');
        }
      }}><img src="/brand-logo-symbol.svg" alt=""/>たて糸♾️よこ糸</button>
      {accountName && <span className="fp-home-account" title={accountName}>
        <span className="fhg-sr-only">ログイン中：</span>{accountName}
      </span>}
      {onSettings && <span className="fp-home-header-icons">
        <button type="button" aria-label="設定" onClick={onSettings}><Settings aria-hidden="true"/></button>
      </span>}
    </header>
    <main className="fp-home-main">
      <section className="fp-home-hero" aria-label="家族のチカラは、人生を照らす。">
        <h1>家族のチカラは、<br/>人生を照らす。</h1>
      </section>
      {loading ? <section className="fp-home-loading" role="status">
        <span className="fhg-sr-only">家族のホームを読み込んでいます</span>
        <div/><div/><div/>
      </section> : <section className="fp-home-growth-layout" aria-label="家族のホーム">
        {growth?.message && <p role="status" className="fhg-empty">{growth.message}</p>}
        <FamilyHomeGrowth key={storageKey} books={books} onResumeBook={onResumeBook}
          producingPeople={producingPeople} onOpenPerson={onOpenPerson}
          stats={growth ? growth.stats : {people:{total:people.length}}} status={growth?.status}
          summary={growth?.summary} news={growth?.news} onActivity={growth?.onActivity}
          people={people} onTree={onTree} treeIllustration={treeIllustration} onPickRecords={onPickRecords} onParticipants={onParticipants}/>
        {!selfId && onAddPerson && <button type="button" className="fp-home-primary" onClick={onAddPerson}><Plus aria-hidden="true"/>自分を登録する</button>}
        {peopleSection}
        <div className="fhg-utilities">
          {onOpenBook && <button type="button" onClick={onOpenBook}>人生のBOOKについて見る</button>}
          {(sampleBookHref || desktopSampleBookHref) && <a href={sampleBookHref || desktopSampleBookHref}>完成BOOKのサンプルを見る</a>}
          <a href="https://www.tateito-yokoito.jp/" target="_blank" rel="noopener noreferrer">たて糸♾️よこ糸のサービスを見る</a>
        </div>
        {onSwitchAccount && <button type="button" className="fp-home-switch-account" onClick={onSwitchAccount}>別のアカウントで開く</button>}
      </section>}
    </main>
    {navigation}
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
