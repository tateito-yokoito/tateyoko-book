import React, { useEffect, useState } from 'react';
import { extendedPublicFamilyDemoTree } from './lib/familyTreeDemoData.js';

const nameById = new Map(extendedPublicFamilyDemoTree().people.map(person => [person.id, person.display_name]));
const names = ids => ids.map(id => nameById.get(id)).filter(Boolean).join('、');

function ReviewAudio({ clip }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const [type, encoded] = clip.split(',');
    const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    const source = URL.createObjectURL(new Blob([bytes], {type:type.slice(5).split(';')[0]}));
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [clip]);
  return url && <audio controls preload="none" src={url}/>;
}

export default function TsumugiDemoPublication({ client, onClose }) {
  const [items, setItems] = useState(null);
  const [choice, setChoice] = useState({recordIds:[], storyIds:[]});
  const [review, setReview] = useState(null);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function call(action, params = {}) {
    const response = await client.functions.invoke('tsumugi-demo', {body:{action, ...params}});
    if (response.error) {
      const detail = await response.error.context?.json?.().catch(() => null);
      throw new Error(detail?.error || '公開デモの内容を読み込めませんでした。');
    }
    return response.data;
  }

  async function load() {
    const list = await call('list');
    setItems(list);
    setChoice({
      recordIds:list.recordIds.filter(id => list.records.some(record => record.id === id)),
      storyIds:list.storyIds.filter(id => list.stories.some(story => story.id === id)),
    });
    setReview(null);
  }

  async function run(operation) {
    setError('');
    setNotice('');
    setBusy(true);
    try { await operation(); }
    catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }

  useEffect(() => { void run(load); }, [client]);

  function toggle(kind, id, checked) {
    setChoice(previous => ({...previous, [kind]:checked ? [...previous[kind], id] : previous[kind].filter(value => value !== id)}));
    setReview(null);
  }

  function pickList(label, kind, list) {
    return <fieldset>
      <legend>{label}</legend>
      {list.length ? list.map(item => <label key={item.id} style={{display:'block'}}>
        <input type="checkbox" checked={choice[kind].includes(item.id)}
          onChange={event => toggle(kind, item.id, event.target.checked)} /> {item.title || 'タイトルなし'}（{names(item.personIds)}）
      </label>) : <p className="fp-note">追加された項目はありません。</p>}
    </fieldset>;
  }

  return <div className="fp-app"><main className="fp-section">
    <button className="fp-secondary" type="button" onClick={onClose} disabled={busy}>紡木家へ戻る</button>
    <h1>公開デモに載せる内容</h1>
    <p>紡木家に保存した写真と語りから、公開デモで見せるものを選びます。</p>
    {items && <fieldset disabled={busy}>
      {pickList('写真', 'recordIds', items.records)}
      {pickList('語りと添付音声', 'storyIds', items.stories)}
      <button className="fp-secondary" type="button" onClick={() => run(load)}>一覧を更新する</button>
      <button className="fp-primary" type="button" onClick={() => run(async () => {
        setReview(await call('review', {...choice, revision:items.revision}));
      })}>公開する内容を確認する</button>
    </fieldset>}
    {!items && !busy && <button className="fp-secondary" type="button" onClick={() => run(load)}>再読み込み</button>}
    {review && <section className="fp-card" aria-label="公開する内容の確認">
      <h2>訪問者に表示される写真と語り</h2>
      {review.selection.records.map(item => <figure key={item.id}>
        <img src={item.sourceUrl} alt={item.title || names(item.personIds)} style={{maxWidth:'min(100%, 380px)'}} />
        <figcaption>{names(item.personIds)} {item.title} {item.memo}</figcaption>
      </figure>)}
      {review.selection.stories.map(item => <article key={item.id}>
        <h3>{names([item.personId])} {item.question}</h3><p>{item.body}</p>
        {item.clips.map((clip, index) => <ReviewAudio key={index} clip={clip}/>)}
      </article>)}
      {!review.selection.records.length && !review.selection.stories.length &&
        <p>追加の写真・語りがない状態に切り替わります。</p>}
      <button className="fp-primary" type="button" disabled={busy} onClick={() => run(async () => {
        await call('publish', {...choice, revision:items.revision, digest:review.digest});
        setReview(null);
        setNotice('確認した内容を公開デモに反映しました。');
        await load();
      })}>確認した内容を公開デモに反映</button>
    </section>}
    {busy && <p role="status">処理しています…</p>}
    {notice && <p role="status">{notice} <a href="/demo" target="_blank" rel="noreferrer">公開デモを開く</a></p>}
    {error && <p role="alert">{error}</p>}
  </main></div>;
}
