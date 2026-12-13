import React, { useId, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, ImagePlus, Network, Users } from 'lucide-react';
import FamilyAvatar from './FamilyAvatar.jsx';
import { timelinePhotoAccept } from './lib/familyTimelinePhotos.js';
import './family-home-growth.css';

const indicators = [
  ['people','登録人物','人'], ['participants','参加家族','人'], ['generations','つながり','世代'],
  ['stories','人生の語り','話'], ['memories','思い出','件'], ['books','完成BOOK','冊'],
];

const formatDate = new Intl.DateTimeFormat('ja-JP',{ timeZone:'Asia/Tokyo',month:'long',day:'numeric' });
const formatNumber = new Intl.NumberFormat('ja-JP');

function useExpanded(key) {
  const [expanded,setExpanded] = useState(() => {
    try { return localStorage.getItem(key) !== 'closed'; }
    catch { return true; }
  });
  return [expanded,() => {
    const next = !expanded;
    setExpanded(next);
    try { localStorage.setItem(key,next ? 'open' : 'closed'); }
    catch { /* The current view can still be expanded. */ }
  }];
}

function FoldButton({ expanded, controls, label, onClick, children }) {
  return <button type="button" className="fhg-fold" aria-label={label} aria-expanded={expanded}
    aria-controls={controls} onClick={onClick}>
    {children}<ChevronDown aria-hidden="true"/>
  </button>;
}

function BooksInProduction({ books, onResume }) {
  const [expanded,setExpanded] = useState(false);
  const id = useId();
  if (!books.length) return null;
  const row = book => <button key={book.id} type="button" className="fhg-resume" onClick={() => onResume(book)}>
    <BookOpen aria-hidden="true"/><span><strong>{book.name}さんのBOOK</strong><small>制作を再開する</small></span><ChevronRight aria-hidden="true"/>
  </button>;
  return <section className="fhg-books" aria-label="制作中のBOOK">
    <h2>制作中のBOOK</h2>
    <div className="fhg-book-first">{row(books[0])}
      {books.length>1 && <FoldButton expanded={expanded} controls={id} onClick={() => setExpanded(!expanded)}
        label={expanded ? 'ほかの制作中BOOKを折りたたむ' : 'ほかの制作中BOOKを表示'}>他{books.length-1}冊</FoldButton>}
    </div>
    {books.length>1 && <div id={id} className="fhg-other-books" hidden={!expanded}>{books.slice(1).map(row)}</div>}
  </section>;
}

function MetricValue({ metric, unit }) {
  return metric?.total == null ? '—' : <>{formatNumber.format(metric.total)}<small>{unit}</small></>;
}

function GrowthCard({ storageKey, stats, status, onTree }) {
  const [open,toggle] = useExpanded(storageKey + ':growth');
  const id = useId();
  const m = stats || {};
  return <section className="fhg-growth" aria-label="家系図と家族の成長">
    <div className="fhg-tree-head">
      <button type="button" className="fhg-tree-link" onClick={onTree}>
        <Network aria-hidden="true"/><span><strong>家系図を開く <ChevronRight aria-hidden="true"/></strong><small>みんなで育てる 家族の宝</small></span>
      </button>
      <FoldButton expanded={open} controls={id} onClick={toggle} label={open ? '家系図の情報を折りたたむ' : '家系図の情報を展開する'}/>
    </div>
    <div id={id}>
      {status === 'error' ? <p className="fhg-empty" role="status">家族の情報を読み込めませんでした。</p> :
        status === 'loading' ? <p className="fhg-empty" role="status">家族の情報を読み込んでいます。</p> :
        open ? <><dl className="fhg-metrics">{indicators.map(([key,label,unit]) =>
          <div key={key}><dt>{label}{m[key]?.increase>0 && <span className="fhg-gain">＋{m[key].increase}{unit}</span>}</dt>
            <dd><MetricValue metric={m[key]} unit={unit}/></dd></div>)}</dl>
          <p className="fhg-metrics-note">＋は直近30日間の増加</p></> :
          <div className="fhg-overview">
            <div><b><MetricValue metric={m.people} unit="人"/></b>のつながり{m.people?.increase>0 && <span className="fhg-gain">＋{m.people.increase}人</span>}
              <span> ・ <MetricValue metric={m.participants} unit="人"/>が参加中</span></div>
            <div>語り<MetricValue metric={m.stories} unit="話"/> ・ 思い出<MetricValue metric={m.memories} unit="件"/> ・ BOOK<MetricValue metric={m.books} unit="冊"/></div>
          </div>}
    </div>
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

function News({ storageKey, news, status, people, onActivity, onPickRecords }) {
  const id = useId();
  const [open,toggle] = useExpanded(storageKey + ':news');
  const [all,setAll] = useState(false);
  const [openBatch,setOpenBatch] = useState(null);
  const unread = news.filter(item => item.unread).length;
  const byId = new Map(people.map(person => [person.id,person]));
  return <section className="fhg-news">
    <header><h2>家族の新しい記録</h2>
      {unread>0 && <span className="fhg-news-count">新着{unread}件</span>}
      <FoldButton expanded={open} controls={id} onClick={toggle} label={open ? '新しい記録を折りたたむ' : '新しい記録を展開する'}/>
    </header>
    <div id={id} hidden={!open} className="fhg-news-content">
      <div className="fhg-news-list">
        {news.length ? <>
          {(all ? news : news.slice(0,3)).map(item => {
            const portrait = byId.get(item.actor_person_id || item.person_id);
            const expanded = openBatch === item.key;
            const batchId = id + '-' + item.key;
            return <div className="fhg-news-item" key={item.key}>
              <button className="fhg-news-row" type="button" aria-expanded={item.count>1 ? expanded : undefined}
                aria-controls={item.count>1 ? batchId : undefined} onClick={() => {
                  if (item.count>1) setOpenBatch(expanded ? null : item.key);
                  else onActivity(item);
                }}>
                <span className="fhg-avatar">{portrait ? <FamilyAvatar person={portrait}/> : <Users aria-hidden="true"/>}</span>
                <span><small>{item.unread && <b className="fhg-new">NEW</b>} <time dateTime={item.at}>{formatDate.format(new Date(item.at))}</time></small>
                  <strong>{activityLabel(item)}</strong>{item.count===1 && item.title && <small>{item.title}</small>}</span>
                {item.count>1 ? <ChevronDown aria-hidden="true"/> : <ChevronRight aria-hidden="true"/>}
              </button>
              {item.count>1 && <ul id={batchId} className="fhg-batch" hidden={!expanded}>
                {item.entries.map((entry,index) => <li key={entry.key}><button type="button" onClick={() => onActivity(entry)}>
                  <span>{(entry.kind === 'person' ? entry.subject_name : entry.title) || `思い出 ${index+1}`}</span>
                  {entry.unread && <b className="fhg-new">NEW</b>}<ChevronRight aria-hidden="true"/>
                </button></li>)}
              </ul>}
            </div>;
          })}
          {news.length>3 && <button className="fhg-more" type="button" aria-expanded={all} onClick={() => setAll(!all)}>{all ? '最新3件に戻す' : 'すべて見る'} <ChevronRight aria-hidden="true"/></button>}
        </> : <p className="fhg-empty" role="status">{status === 'error' ? '新しい記録を読み込めませんでした。' :
          status === 'loading' ? '読み込み中…' : '新しい記録が追加されると、ここに表示されます。'}</p>}
      </div>
    </div>
    {onPickRecords && <label className="fhg-upload"><ImagePlus aria-hidden="true"/>写真・動画を残す
      <input type="file" accept={timelinePhotoAccept} multiple aria-label="写真・動画を残す" onChange={event => {
        const files = Array.from(event.currentTarget.files || []);
        event.currentTarget.value = '';
        if (files.length) onPickRecords(files);
      }}/></label>}
  </section>;
}

export default function FamilyHomeGrowth({ storageKey, books, onResumeBook, stats, status, news, people, onTree, onActivity, onPickRecords }) {
  return <>
    <BooksInProduction books={books} onResume={onResumeBook}/>
    <GrowthCard storageKey={storageKey} stats={stats} status={status} onTree={onTree}/>
    <News storageKey={storageKey} status={status} news={news} people={people} onActivity={onActivity} onPickRecords={onPickRecords}/>
  </>;
}
