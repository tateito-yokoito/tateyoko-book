import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, ExternalLink, Home, Image, ImagePlus, Network, Plus, Settings, Users } from 'lucide-react';
import FamilyHomeGrowth from './FamilyHomeGrowth.jsx';
import FamilyAvatar from './FamilyAvatar.jsx';
import { timelinePhotoAccept } from './lib/familyTimelinePhotos.js';
import './family-place-home.css';
import './family-place-home-desktop.css';

const recordExamples = [
  { image:'/site/hp-renewal/nenrin/spring-school.jpg', copy:'残しておきたい。大切な気持ちも。' },
  { image:'/site/hp-renewal/nenrin/autumn-album.jpg', copy:'残しておきたい。大切な写真も。' },
  { image:'/site/hp-renewal/nenrin/winter-letter.jpg', copy:'残しておきたい。大切な手紙も。' },
];

function FamilyHomeRecordEntry({ onPick }) {
  const [index, setIndex] = useState(0);
  const hasOpened = useRef(false);
  useEffect(() => {
    if (hasOpened.current || !window.matchMedia('(min-width: 800px)').matches) return;
    hasOpened.current = true;
    const key = 'family-home-record-example';
    try {
      const saved = window.sessionStorage.getItem(key);
      const previous = saved === null ? -1 : Number(saved);
      const next = Number.isInteger(previous) && previous >= 0 && previous < recordExamples.length
        ? (previous + 1) % recordExamples.length : 0;
      window.sessionStorage.setItem(key, String(next));
      setIndex(next);
    } catch { /* The entry can still show an example without storage. */ }
  }, []);
  const example = recordExamples[index];
  return <section className="fp-home-record-entry" aria-labelledby="fp-home-record-heading">
    <div className="fp-home-record-heading">
      <h2 id="fp-home-record-heading">家族の記録</h2>
      <p>家族の残しておきたいこと。全部ここに。</p>
    </div>
    {onPick && <label className="fp-home-record-upload">
      <ImagePlus aria-hidden="true"/>写真・動画を残す
      <input type="file" accept={timelinePhotoAccept} multiple aria-label="写真・動画を残す" onChange={event => {
        const files = Array.from(event.currentTarget.files || []);
        event.currentTarget.value = '';
        if (files.length) onPick(files);
      }}/>
    </label>}
    <div className="fp-home-record-example"><img width="104" height="78" src={example.image} alt=""/>
      <p>{example.copy}</p>
    </div>
  </section>;
}

const treeIllustrationPeople = [
  'top x1 man senior', 'top x2 woman senior', 'top x3 man senior', 'top x4 woman senior',
  'mid p1 man middle', 'mid p2 woman middle', 'you me man adult',
];

function FamilyTreeShowcase() {
  return <span className="pc-tree-showcase" aria-hidden="true">
    <span className="pc-tree-showcase-top">
      <Network/><strong>家系図を開く</strong><ChevronRight className="pc-tree-showcase-chevron"/>
    </span>
    <span className="pc-tree-showcase-body">
      <span className="pc-tree-showcase-copy">みんなで育てる<strong>家族の宝</strong></span>
      <span className="pc-tree-showcase-art">
        <svg viewBox="0 0 220 225" preserveAspectRatio="none">
          <path d="M29 73V92H81V73M55 92V110M139 73V92H191V73M165 92V110M55 149V165H165V149"
            fill="none" stroke="#90aa85" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
          <g fill="none" stroke="#b8c9aa" strokeWidth="1.2" strokeDasharray="2 5">
            <path d="M29 41V17M81 41V17M139 41V17M191 41V17"/>
          </g>
        </svg>
        <span className="pc-tree-showcase-note">広がる。深まる。見えてくる。</span>
        {treeIllustrationPeople.map((classes, index) => <span key={index} className={`pc-tree-showcase-avatar ${classes}`}>
          <img src="/assets/family-avatar-final-20261123.png" alt=""/>
        </span>)}
      </span>
    </span>
  </span>;
}

export function familyHomeDisplayGroups(groups) {
  return groups.length === 1 && !groups[0].is_initial
    ? [{ ...groups[0], is_initial: true }]
    : groups;
}

function FamilyPeople({ people, groups, storageKey, onOpenPerson, onManageGroups }) {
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
      const expanded = open[group.id] ?? group.is_initial;
      return <section key={group.id} className="fp-home-group">
        <h3><button type="button" aria-expanded={expanded} onClick={() => toggle(group.id, !expanded)}>
          <strong>{group.name}</strong><span>{group.people.length}人</span><ChevronDown aria-hidden="true"/>
        </button></h3>
        {expanded && (group.people.length ? cards(group.people) : <p className="fp-home-people-empty">表示する人物がいません。</p>)}
      </section>;
    }) : <p className="fp-home-people-empty">まだ家族は登録されていません。</p>}
  </>;
}

export default function FamilyHome({ people = [], relations = [], groups = [], books = [], selfId, storageKey, onAddPerson, onOpenPerson,
  onTree, onOpenBook, onResumeBook, onSwitchAccount, onSettings, onManageGroups, onPickRecords, sampleBookHref = null, desktopSampleBookHref = null, growth = null }) {
  const resumablePeople = new Set(books.map(book => book.personId));
  const producingPeople = people.filter(person => person.book_in_production && !resumablePeople.has(person.id));
  const treeIllustration = <span className="mobile-tree-visual" aria-hidden="true">
    <svg viewBox="0 0 78 56"><path d="M19 23V28H59V23M39 28V33" fill="none" stroke="#8fa886" strokeWidth="1.5" strokeLinecap="round"/></svg>
    <span className="mobile-tree-person first"><FamilyAvatar person={{gender:'male',birth_year:1950}}/></span>
    <span className="mobile-tree-person second"><FamilyAvatar person={{gender:'female',birth_year:1953}}/></span>
    <span className="mobile-tree-person third"><FamilyAvatar person={{gender:'male',birth_year:1981}}/></span>
  </span>;
  const treeEntry = <button type="button" className="fp-home-tree-entry pc-tree-feature" onClick={onTree} aria-label="家系図を開く">
          <span className="fp-home-tree-icon"><Network aria-hidden="true"/></span>
          <span className="pc-tree-copy"><strong>家系図を開く</strong><span className="mobile-tree-tagline">みんなで育てる 家族の宝</span></span>
          {treeIllustration}
          <FamilyTreeShowcase/>
          <ChevronRight aria-hidden="true"/>
        </button>;
  const peopleSection = <section id="fp-home-people">
          <div className="fp-home-people-heading"><h2>家族の人たち</h2>
            {selfId && onAddPerson && <button type="button" onClick={onAddPerson}><Plus aria-hidden="true"/>家族を追加</button>}
          </div>
          <FamilyPeople key={storageKey} people={people} groups={groups} storageKey={storageKey}
            onOpenPerson={onOpenPerson} onManageGroups={onManageGroups}/>
        </section>;
  return <div className={growth ? "fp-home-shell fp-home-growth-v5" : "fp-home-shell"}>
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
      {growth ? <section className="fp-home-growth-layout" aria-label="家族のホーム">
        {growth.message && <p role="status" className="fhg-empty">{growth.message}</p>}
        <FamilyHomeGrowth key={storageKey} books={books} onResumeBook={onResumeBook}
          stats={growth.stats} summary={growth.summary} news={growth.news} status={growth.status} onActivity={growth.onActivity}
          people={people} onTree={onTree} treeIllustration={treeIllustration} onPickRecords={onPickRecords}/>
        {!selfId && onAddPerson && <button type="button" className="fp-home-primary" onClick={onAddPerson}><Plus aria-hidden="true"/>自分を登録する</button>}
        {peopleSection}
        <div className="fhg-utilities">
          {onOpenBook && <button type="button" onClick={onOpenBook}>人生のBOOKについて見る</button>}
          {(sampleBookHref || desktopSampleBookHref) && <a href={sampleBookHref || desktopSampleBookHref}>完成BOOKのサンプルを見る</a>}
          <a href="https://www.tateito-yokoito.jp/" target="_blank" rel="noopener noreferrer">たて糸♾️よこ糸のサービスを見る</a>
        </div>
        {onSwitchAccount && <button type="button" className="fp-home-switch-account" onClick={onSwitchAccount}>別のアカウントで開く</button>}
      </section> : <section className="fp-home-content" aria-label="家族の人生の物語">
        <div className="fp-home-desktop-tree">{treeEntry}</div>
        <FamilyHomeRecordEntry onPick={onPickRecords}/>
        <div className="fp-home-primary-column">
        <div className="fp-home-stories-card">
        <h2>家族の人生の物語</h2>
        {books.map(book => <button key={book.id} type="button" className="fp-home-book-row"
          onClick={() => onResumeBook(book)}>
          <BookOpen className="pc-mobile-only" aria-hidden="true"/>
          <span className="pc-book-cover" aria-hidden="true"><span>年輪</span><b>{book.name}</b><small>人生の物語</small></span>
          <span className="pc-mobile-only"><strong>{book.name}さんのBOOK</strong><small>制作を再開する</small></span>
          <span className="pc-feature-copy"><small>制作中のBOOK</small><strong>{book.name}さんのBOOK</strong><span>続きから、人生の物語を紡ぐ</span><em>制作を再開する <ChevronRight aria-hidden="true"/></em></span>
          <ChevronRight className="pc-mobile-only" aria-hidden="true"/>
        </button>)}
        {producingPeople.map(person => <button key={person.id} type="button" className="fp-home-book-row"
          onClick={() => onOpenPerson(person.id)} aria-label={`${person.display_name}さんの人物ページを開く（BOOK制作中）`}>
          <BookOpen className="pc-mobile-only" aria-hidden="true"/>
          <span className="pc-book-cover" aria-hidden="true"><span>年輪</span><b>{person.display_name}</b><small>人生の物語</small></span>
          <span className="pc-mobile-only"><strong>{person.display_name}さんのBOOK</strong><small>BOOK制作中</small></span>
          <span className="pc-feature-copy"><small>制作中のBOOK</small><strong>{person.display_name}さんのBOOK</strong><span>人物ページから続きを開く</span><em>人物ページを開く <ChevronRight aria-hidden="true"/></em></span>
          <ChevronRight className="pc-mobile-only" aria-hidden="true"/>
        </button>)}
        {!books.length && (onOpenBook ? <button type="button" className="fp-home-book-row pc-book-intro" onClick={onOpenBook}>
          <BookOpen aria-hidden="true"/><strong>人生のBOOKについて見る</strong><ChevronRight aria-hidden="true"/>
        </button> : !producingPeople.length && !sampleBookHref && <p className="fp-home-people-empty">人物ページから家族の物語を読めます。</p>)}
        {sampleBookHref && <a className="fp-home-book-row" href={sampleBookHref}>
          <BookOpen aria-hidden="true"/><strong>完成BOOKのサンプルを見る</strong><ChevronRight aria-hidden="true"/>
        </a>}
        {!selfId && onAddPerson && <button type="button" className="fp-home-primary" onClick={onAddPerson}><Plus aria-hidden="true"/>自分を登録する</button>}
        {desktopSampleBookHref && !sampleBookHref && <a className="fp-home-book-row pc-sample-book"
          href={desktopSampleBookHref}><BookOpen aria-hidden="true"/><strong>完成BOOKのサンプルを見る</strong><ChevronRight aria-hidden="true"/></a>}
        <a className="pc-service-site-link" href="https://www.tateito-yokoito.jp/" target="_blank" rel="noopener noreferrer">
          <span>人生の物語を、本とWebブックに。<strong>たて糸♾️よこ糸のサービスを見る</strong></span><ExternalLink aria-hidden="true"/>
        </a>
        </div>
        <div className="fp-home-mobile-tree">{treeEntry}</div>
        </div>
        {peopleSection}
        {onSwitchAccount && <button type="button" className="fp-home-switch-account" onClick={onSwitchAccount}>別のアカウントで開く</button>}
      </section>}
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
