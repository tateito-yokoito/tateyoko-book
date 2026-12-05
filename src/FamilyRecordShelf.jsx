import React, { useEffect, useState } from 'react';
import { ChevronLeft, ImagePlus, LockKeyhole, Play } from 'lucide-react';
import { timelineAssetType, timelinePhotoAccept, validateFamilyMediaFiles } from './lib/familyTimelinePhotos.js';
import { loadPreviewRecords, savePreviewRecords } from './lib/familyRecordsPreviewStore.js';
import './family-record-shelf.css';

function RecordMedia({ record, full = false }) {
  const [objectUrl, setObjectUrl] = useState('');
  useEffect(() => {
    if (!record.file) return;
    const url = URL.createObjectURL(record.file);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [record.file]);
  const url = record.url || objectUrl;
  if (!url) return null;
  if (record.kind !== 'video') return <img src={url} alt={full ? record.title || '記録の写真' : ''} loading="lazy"/>;
  return <>
    <video src={full ? url : url + '#t=0.001'} controls={full} muted={!full} playsInline
      preload={full ? 'metadata' : 'auto'} aria-label={full ? record.title || '記録の動画' : undefined} aria-hidden={!full}/>
    {!full && <span className="frs-play"><Play size={15} fill="currentColor" aria-hidden="true"/></span>}
  </>;
}

function RelatedPeoplePicker({ people, selected, onChange, disabled }) {
  const [search, setSearch] = useState('');
  const given = people.filter(person => selected.includes(person.id));
  const matches = people.filter(person => person.display_name.includes(search.trim()));
  return <fieldset className="frs-people" disabled={disabled}>
    <legend>関連する人物</legend>
    <div className="frs-picked">{given.map(person => <span key={person.id}>{person.display_name}</span>)}</div>
    <details>
      <summary>人物を追加・変更</summary>
      {people.length > 5 && <label>名前で探す<input type="search" value={search}
        onChange={event => setSearch(event.target.value)}/></label>}
      <div className="frs-person-options">
        {matches.map(person => <label key={person.id}>
          <input type="checkbox" checked={selected.includes(person.id)} onChange={event =>
            onChange(event.target.checked ? [...selected, person.id] : selected.filter(id => id !== person.id))}/>
          {person.display_name}
        </label>)}
        {matches.length === 0 && <p>該当する人物がいません。</p>}
      </div>
    </details>
  </fieldset>;
}

export default function FamilyRecordShelf({ person, people, samples }) {
  const [stored, setStored] = useState(null);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    loadPreviewRecords().then(rows => { if (active) setStored(rows); }).catch(() => {
      if (active) setError('このブラウザーの保存領域を開けませんでした。');
    });
    return () => { active = false; };
  }, []);

  const records = [...new Map([...samples, ...(stored || [])].map(record => [record.id, record])).values()]
    .filter(record => record.personIds.includes(person.id))
    .sort((a,b) => b.createdAt.localeCompare(a.createdAt) || (a.position || 0) - (b.position || 0));

  const pick = event => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    setError('');
    setNotice('');
    try {
      validateFamilyMediaFiles(files);
      const createdAt = new Date().toISOString();
      setDraft({
        mode:'add', personIds:[person.id],
        records:files.map((file, position) => ({
          id:crypto.randomUUID(), file, kind:timelineAssetType(file), createdAt, position,
        })),
      });
    } catch (cause) { setError(cause.message); }
  };

  const edit = record => {
    setError('');
    setNotice('');
    setDraft({ mode:'edit', personIds:record.personIds, record:{ ...record } });
  };

  const save = async event => {
    event.preventDefault();
    if (!draft.personIds.length || saving) return;
    setError('');
    setSaving(true);
    try {
      const updates = draft.mode === 'add'
        ? draft.records.map(record => ({ ...record, personIds:draft.personIds }))
        : [{ ...draft.record, personIds:draft.personIds, title:(draft.record.title || '').trim(), memo:(draft.record.memo || '').trim() }];
      await savePreviewRecords(updates);
      setStored(previous => [...previous.filter(record => !updates.some(update => update.id === record.id)), ...updates]);
      setNotice(draft.mode === 'add' ? `${updates.length}件を保存しました。` : '記録を更新しました。');
      setDraft(null);
    } catch { setError('保存できませんでした。ブラウザーの空き容量を確認して、もう一度お試しください。'); }
    finally { setSaving(false); }
  };

  return <section className="frs" aria-label="人物の記録">
    <p className="frs-preview-note">プレビュー · 選んだファイルはこのブラウザーに保存されます</p>
    {draft ? <form className="frs-editor" onSubmit={save}>
      <button className="frs-back" type="button" disabled={saving} onClick={() => { setDraft(null); setError(''); }}>
        <ChevronLeft size={18} aria-hidden="true"/>記録へ戻る
      </button>
      <h2>{draft.mode === 'add' ? `${draft.records.length}件を追加` : '記録を編集'}</h2>
      {draft.mode === 'add' ? <ul className="frs-draft-media" aria-label="選んだ写真・動画">
        {draft.records.map(record => <li key={record.id} className="frs-media"><RecordMedia record={record}/></li>)}
      </ul> : <div className="frs-media frs-full"><RecordMedia record={draft.record} full/></div>}
      <RelatedPeoplePicker people={people} selected={draft.personIds} disabled={saving}
        onChange={personIds => setDraft(current => ({ ...current, personIds }))}/>
      {draft.mode === 'edit' && <fieldset className="frs-metadata" disabled={saving}>
        <label>タイトル（任意）<input maxLength={100} value={draft.record.title || ''} onChange={event =>
          setDraft({ ...draft, record:{ ...draft.record, title:event.target.value } })}/></label>
        <label>年（任意）<input type="number" min={1} max={9999} inputMode="numeric" placeholder="例 1983"
          value={draft.record.year || ''} onChange={event =>
            setDraft({ ...draft, record:{ ...draft.record, year:event.target.value } })}/></label>
        <label>メモ（任意）<textarea maxLength={1000} rows={3} value={draft.record.memo || ''} onChange={event =>
          setDraft({ ...draft, record:{ ...draft.record, memo:event.target.value } })}/></label>
      </fieldset>}
      {!draft.personIds.length && <p className="frs-help">関連する人物を1人以上選んでください。</p>}
      {error && <p className="fp-error" role="alert">{error}</p>}
      <button className="frs-primary" type="submit" disabled={saving || !draft.personIds.length}>
        {saving ? '保存しています…' : draft.mode === 'add' ? `${draft.records.length}件を保存する` : '変更を保存する'}
      </button>
    </form> : <>
      <div className="frs-toolbar">
        <h2>記録</h2>
        <label className="frs-primary frs-file"><ImagePlus size={19} aria-hidden="true"/>写真・動画を追加
          <input type="file" accept={timelinePhotoAccept} multiple onChange={pick} disabled={!stored}
            aria-label="写真・動画を追加"/>
        </label>
      </div>
      <p className="frs-help">年代やメモは、あとから追加できます。</p>
      {notice && <p className="frs-notice" role="status">{notice}</p>}
      {error && <p className="fp-error" role="alert">{error}</p>}
      {records.length > 0 ? <ul className="frs-grid">
        {records.map((record, index) => <li key={record.id}>
          <button type="button" className="frs-tile" onClick={() => edit(record)} disabled={!stored}
            aria-label={record.title ? `${record.title}を編集` : `未整理の${record.kind === 'video' ? '動画' : '写真'} ${index + 1}を編集`}>
            <span className="frs-media"><RecordMedia record={record}/></span>
            <span className="frs-caption">
              {(record.title || record.memo) && <strong>{record.title || record.memo}</strong>}
              {record.year ? <small>{record.year}年</small> : !record.title && !record.memo && <small>未整理</small>}
            </span>
          </button>
        </li>)}
      </ul> : stored && <p className="frs-empty">この人物に関連する記録はまだありません。</p>}
      <p className="frs-private"><LockKeyhole size={15} aria-hidden="true"/>関連する人物を追加しても、公開範囲は変わりません。</p>
    </>}
  </section>;
}
