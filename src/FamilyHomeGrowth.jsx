import React, { useId, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, Image, ImagePlus, Users } from 'lucide-react';
import FamilyAvatar from './FamilyAvatar.jsx';
import { timelinePhotoAccept } from './lib/familyTimelinePhotos.js';
import './family-home-growth.css';

const indicators = [
  ['people','登録人物','人'], ['participants','参加者','人'], ['generations','つながり','世代'],
  ['stories','人生の語り','話'], ['memories','思い出','件'], ['books','完成BOOK','冊'],
];

const summaryIndicators = [
  ['people','家系図','人'], ['participants','参加','人'], ['memories','記録','件'], ['stories','語り','件'],
];

const formatDate = new Intl.DateTimeFormat('ja-JP',{ timeZone:'Asia/Tokyo',month:'long',day:'numeric' });
const formatNumber = new Intl.NumberFormat('ja-JP');

function FoldButton({ expanded, controls, label, onClick, children }) {
  return <button type="button" className="fhg-fold" aria-label={label} aria-expanded={expanded}
    aria-controls={controls} onClick={onClick}>
    {children}<ChevronDown aria-hidden="true"/>
  </button>;
}

function BooksInProduction({ books, onResume, producingPeople, onOpenPerson }) {
  const [expanded,setExpanded] = useState(false);
  const id = useId();
  if (!books.length && !producingPeople.length) return null;
  const row = book => <button key={book.id} type="button" className="fhg-resume" onClick={() => onResume(book)}>
    <BookOpen aria-hidden="true"/><span><strong>{book.name}さんのBOOK</strong><small>制作を再開する</small></span><ChevronRight aria-hidden="true"/>
  </button>;
  return <section className="fhg-books" aria-label="制作中のBOOK">
    <h2>制作中のBOOK</h2>
    {books.length > 0 && <div className="fhg-book-first">{row(books[0])}
      {books.length>1 && <FoldButton expanded={expanded} controls={id} onClick={() => setExpanded(!expanded)}
        label={expanded ? 'ほかの制作中BOOKを折りたたむ' : 'ほかの制作中BOOKを表示'}>他{books.length-1}冊</FoldButton>}
    </div>}
    {books.length>1 && <div id={id} className="fhg-other-books" hidden={!expanded}>{books.slice(1).map(row)}</div>}
    {producingPeople.map(person => <button key={person.id} type="button" className="fhg-resume"
      onClick={() => onOpenPerson(person.id)} aria-label={`${person.display_name}さんの人物ページを開く（BOOK制作中）`}>
      <BookOpen aria-hidden="true"/><span><strong>{person.display_name}さんのBOOK</strong><small>人物ページを開く</small></span>
      <ChevronRight aria-hidden="true"/>
    </button>)}
  </section>;
}

function MetricValue({ metric, unit }) {
  return metric?.total == null ? '—' : <>{formatNumber.format(metric.total)}<small>{unit}</small></>;
}

function GrowthCard({ stats, status, onTree, treeIllustration, onParticipants }) {
  const [open,setOpen] = useState(false);
  const id = useId();
  const metrics = stats || {};
  const peopleOnly = status === undefined;
  const hasIncrease = indicators.some(([key]) => metrics[key]?.increase > 0);
  return <section className="fhg-growth" aria-label="家系図と家族のつながり">
    <button type="button" className="fhg-tree-link" onClick={onTree} aria-label="家系図を開く">
      <span className="fhg-tree-copy">
        <strong>家系図を開く</strong>
        <small className="fhg-tree-tagline">みんなで育てる家族の宝</small>
      </span>
      {treeIllustration}<ChevronRight aria-hidden="true"/>
    </button>
    {peopleOnly ? <p className="fhg-growth-visible-count">
      <span>家系図</span><strong><MetricValue metric={metrics.people} unit="人"/></strong>
    </p> : <>
    <div className="fhg-growth-controls">
    <button type="button" className="fhg-fold fhg-growth-toggle" aria-expanded={open}
      aria-controls={id} onClick={() => setOpen(value => !value)}>
      {open ? <span>参加状況</span> : <span className="fhg-growth-summary">{summaryIndicators.map(([key,label,unit]) =>
        <span key={key} className={key === 'participants' && onParticipants ? 'fhg-participant-slot' : undefined}
          aria-hidden={key === 'participants' && onParticipants ? true : undefined}><span>{label}</span><b><MetricValue metric={metrics[key]} unit={unit}/></b></span>)}</span>}
      <ChevronDown aria-hidden="true"/>
    </button>
    {!open && onParticipants && <div className="fhg-participant-target">
      <div className="fhg-growth-summary">
        <button type="button" onClick={onParticipants} aria-label={metrics.participants?.total == null ?
          'この家系図の参加者を開く' : `参加 ${formatNumber.format(metrics.participants.total)}人・この家系図の参加者を開く`}>
          <span>参加</span><b><MetricValue metric={metrics.participants} unit="人"/></b>
        </button>
      </div>
    </div>}
    </div>
    <div id={id} className="fhg-growth-content" hidden={!open}>
      {status === 'error' ? <p className="fhg-empty" role="status">家族の情報を読み込めませんでした。</p> :
        status === 'loading' ? <p className="fhg-empty" role="status">家族の情報を読み込んでいます。</p> :
        <><dl className="fhg-metrics">{indicators.map(([key,label,unit]) =>
          <div key={key}><dt>{label}{metrics[key]?.increase>0 && <span className="fhg-gain">＋{metrics[key].increase}{unit}</span>}</dt>
            <dd>{key === 'participants' && onParticipants ?
              <button type="button" className="fhg-participant-detail-link" onClick={onParticipants}
                aria-label="この家系図の参加者を開く"><MetricValue metric={metrics[key]} unit={unit}/></button>
              : <MetricValue metric={metrics[key]} unit={unit}/>}</dd></div>)}</dl>
          {hasIncrease && <p className="fhg-metrics-note">＋は直近30日間の増加</p>}</>}
    </div>
    </>}
  </section>;
}

function activityLabel(item) {
  const actor = item.actor_name ? item.actor_name + 'さんが' : '';
  switch (item.kind) {
    case 'person': return actor ? actor + (item.count>1 ? `家系図に${item.count}人を登録しました` : '家系図に人物を登録しました') :
      `家系図に${item.count}人が加わりました`;
    case 'participant': return '新しい家族が参加しました';
    case 'story': return actor ? actor + '人生の語りを残しました' : '人生の語りが追加されました';
    case 'memory': return actor ? actor + `思い出を${item.count}件追加しました` : `思い出が${item.count}件追加されました`;
    case 'event': return actor ? actor + '年表に出来事を追加しました' : '年表に出来事が追加されました';
    case 'book': return item.subject_name ? item.subject_name + 'さんのBOOKが完成しました' : 'BOOKが完成しました';
    default: return '';
  }
}

function News({ summary, news, status, people, onActivity, onPickRecords }) {
  const id = useId();
  const [open,setOpen] = useState(false);
  const [openBatch,setOpenBatch] = useState(null);
  const byId = new Map(people.map(person => [person.id,person]));

  function renderRecord(item) {
    if(item.kind==='inventory')return <div className="fhg-news-row">
      <span>{item.label}</span><time dateTime={item.at}>{formatDate.format(new Date(item.at))}</time>
    </div>;
    const portrait = byId.get(item.actor_person_id || item.person_id);
    const expanded = openBatch === item.key;
    const batchId = id + '-' + item.key;
    return <div className="fhg-news-item" key={item.key}>
      <button className="fhg-news-row" type="button" aria-expanded={item.count>1 ? expanded : undefined}
        aria-controls={item.count>1 ? batchId : undefined} onClick={() => {
          if (item.count>1) setOpenBatch(expanded ? null : item.key);
          else onActivity(item);
        }}>
        <span className="fhg-avatar">{portrait ? <FamilyAvatar person={portrait}/> :
          item.kind === 'memory' ? <Image aria-hidden="true"/> : <Users aria-hidden="true"/>}</span>
        <span><strong>{activityLabel(item)}</strong>
          <small>{item.unread && <b className="fhg-new">NEW</b>} <time dateTime={item.at}>{formatDate.format(new Date(item.at))}</time></small>
          {item.count===1 && item.title && <small>{item.title}</small>}</span>
        {item.count>1 ? <ChevronDown aria-hidden="true"/> : <ChevronRight aria-hidden="true"/>}
      </button>
      {item.count>1 && <ul id={batchId} className="fhg-batch" hidden={!expanded}>
        {item.entries.map((entry,index) => <li key={entry.key}><button type="button" onClick={() => onActivity(entry)}>
          <span>{(entry.kind === 'person' ? entry.subject_name : entry.title) || `思い出 ${index+1}`}</span>
          {entry.unread && <b className="fhg-new">NEW</b>}<ChevronRight aria-hidden="true"/>
        </button></li>)}
      </ul>}
    </div>;
  }

  const statusText = status === 'error' ? '記録を読み込めませんでした。' :
    status === 'loading' ? '読み込み中…' : '更新なし';
  const actors = summary?.actors || [];
  const visibleActors = actors.slice(0,4);
  const overflow = actors.length - visibleActors.length;
  const summaryText = summary?.count ? formatNumber.format(summary.count) + '件' : statusText;

  const showHistory = Array.isArray(news);
  return <section className={`fhg-news${showHistory ? ' has-history' : ''}`}>
    <header><h2>家族の記録</h2>
      {onPickRecords && <label className="fhg-upload"><ImagePlus aria-hidden="true"/>写真・動画を残す
        <input type="file" accept={timelinePhotoAccept} multiple aria-label="写真・動画を残す" onChange={event => {
          const files = Array.from(event.currentTarget.files || []);
          event.currentTarget.value = '';
          if (files.length) onPickRecords(files);
        }}/></label>}
    </header>
    {showHistory && <>
    <button type="button" className="fhg-fold fhg-news-summary" aria-expanded={open}
      aria-controls={id} onClick={() => setOpen(value => !value)}>
      <span><span className="fhg-sr-only">直近30日間の</span>更新<span aria-hidden="true">💡</span></span>
      {visibleActors.length > 0 && <span className="fhg-news-actors">
        {visibleActors.map(({id,name}) => <span key={id} className="fhg-avatar" role="img"
          aria-label={name || '更新者'} title={name || undefined}>
          <span aria-hidden="true"><FamilyAvatar person={byId.get(id)}/></span>
        </span>)}
        {overflow > 0 && <span className="fhg-news-actors-more"><span aria-hidden="true">＋{formatNumber.format(overflow)}</span>
          <span className="fhg-sr-only">ほか{formatNumber.format(overflow)}人</span></span>}
      </span>}
      <span>{summaryText}</span><ChevronDown aria-hidden="true"/>
    </button>
    <div id={id} hidden={!open} className="fhg-news-content">
      {summary?.note && <p className="fhg-metrics-note">{summary.note}</p>}
      {news.length ? <ul className="fhg-news-list">{news.map(item => <li key={item.key}>{renderRecord(item)}</li>)}</ul> :
        <p className="fhg-empty" role="status">{statusText}</p>}
    </div>
    </>}
  </section>;
}

export default function FamilyHomeGrowth({ books, onResumeBook, producingPeople, onOpenPerson, stats, status, summary, news, people, onTree, treeIllustration, onActivity, onPickRecords, onParticipants }) {
  return <>
    <div className="fhg-overview">
      <BooksInProduction books={books} onResume={onResumeBook} producingPeople={producingPeople} onOpenPerson={onOpenPerson}/>
      <GrowthCard stats={stats} status={status} onTree={onTree} treeIllustration={treeIllustration} onParticipants={onParticipants}/>
    </div>
    {(news || onPickRecords) && <News summary={summary} status={status} news={news} people={people} onActivity={onActivity} onPickRecords={onPickRecords}/>}
  </>;
}
