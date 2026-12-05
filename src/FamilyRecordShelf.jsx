import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, Crop, ImagePlus, LockKeyhole, Play } from 'lucide-react';
import { PhotoCorrectionFlow } from './App.jsx';
import { orderRecordPeople } from './lib/familyRecordPeople.js';
import { timelineAssetType, timelinePhotoAccept, validateFamilyMediaFiles } from './lib/familyTimelinePhotos.js';
import { loadPreviewRecords, savePreviewRecords } from './lib/familyRecordsPreviewStore.js';
import './family-record-shelf.css';

function RecordMedia({ record, full = false }) {
  const [objectUrl, setObjectUrl] = useState('');
  const file = record.adjustedFile || record.file;
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const url = objectUrl || record.url;
  if (!url) return null;
  if (record.kind !== 'video') return <img src={url} alt={full ? record.title || '記録の写真' : ''} loading="lazy"/>;
  return <>
    <video src={full ? url : url + '#t=0.001'} controls={full} muted={!full} playsInline
      preload={full ? 'metadata' : 'auto'} aria-label={full ? record.title || '記録の動画' : undefined} aria-hidden={!full}/>
    {!full && <span className="frs-play"><Play size={15} fill="currentColor" aria-hidden="true"/></span>}
  </>;
}

function RelatedPeoplePicker({ center, people, relations, groups, selected, onChange, disabled, compact }) {
  const [view, setView] = useState('near');
  const [search, setSearch] = useState('');
  const ordered = orderRecordPeople(center, people, relations);
  const given = ordered.filter(person => selected.includes(person.id));
  const normalize = value => value.normalize('NFKC').replace(/\s/g,'').toLowerCase();
  const matches = ordered.filter(person => normalize(person.display_name).includes(normalize(search)));
  const assigned = new Set(groups.flatMap(group => group.person_ids));
  const sections = [
    ...groups.map(group => ({ ...group, people:matches.filter(person => group.person_ids.includes(person.id)) })),
    { id:'ungrouped', name:'グループに未分類', people:matches.filter(person => !assigned.has(person.id)) },
  ].filter(group => group.people.length);
  const peopleOptions = list => list.map(person => <label key={person.id}>
    <input type="checkbox" checked={selected.includes(person.id)} onChange={event =>
      onChange(event.target.checked ? [...selected, person.id] : selected.filter(id => id !== person.id))}/>
    {person.display_name}{person.id === center.id && <small>この人物</small>}
  </label>);

  return <fieldset className="frs-people" disabled={disabled}>
    <legend>関連する人物</legend>
    <div className="frs-picked">{given.map(person => <span key={person.id}>{person.display_name}</span>)}</div>
    <details className="frs-person-picker" open={!compact}>
      <summary>人物を追加・変更</summary>
      <div className="frs-people-controls">
        <button type="button" aria-pressed={view === 'near'} onClick={() => setView('near')}>家系図で近い順</button>
        {groups.length > 0 && <button type="button" aria-pressed={view === 'groups'} onClick={() => setView('groups')}>家族グループ</button>}
      </div>
      {people.length > 5 && <input type="search" aria-label="名前で探す" placeholder="名前で探す"
        value={search} onChange={event => setSearch(event.target.value)}/>}
      <div className="frs-person-options">
        {view === 'near' ? peopleOptions(matches) : sections.map((group,index) => {
          const ids = group.people.map(person => person.id);
          const count = ids.filter(id => selected.includes(id)).length;
          return <details key={group.id} open={index === 0 || Boolean(search)}>
            <summary><strong>{group.name}</strong><small>{count} / {ids.length}人</small></summary>
            <label className="frs-group-check">
              <input type="checkbox" checked={count === ids.length}
                ref={input => { if (input) input.indeterminate = count > 0 && count < ids.length; }}
                onChange={event => onChange(event.target.checked
                  ? [...new Set([...selected, ...ids])] : selected.filter(id => !ids.includes(id)))}/>
              {search ? '検索結果をまとめて選択' : 'グループをまとめて選択'}
            </label>
            {peopleOptions(group.people)}
          </details>;
        })}
        {matches.length === 0 && <p>該当する人物がいません。</p>}
      </div>
    </details>
  </fieldset>;
}

function dateLabel({ year, month, day }) {
  return year ? `${year}年${month ? `${month}月` : ''}${month && day ? `${day}日` : ''}` : '';
}

export default function FamilyRecordShelf({ person, people, relations = [], groups = [], samples }) {
  const [stored, setStored] = useState(null);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const editorHeading = useRef(null);
  const editorMode = draft?.mode;
  const editorIndex = draft?.index;

  useEffect(() => {
    if (!editorMode || !editorHeading.current) return;
    editorHeading.current.focus({ preventScroll:true });
    editorHeading.current.scrollIntoView({ block:'start' });
  }, [editorMode, editorIndex]);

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

  const beginIndividual = () => setDraft(current => ({
    ...current, mode:'individual', index:0, commonPersonIds:current.personIds,
    record:current.records[0], carryDetails:false,
  }));

  const changeDetails = patch => setDraft(current => ({ ...current, record:{ ...current.record, ...patch } }));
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
      if (draft.mode === 'individual' && draft.index + 1 < draft.records.length) {
        const index = draft.index + 1;
        const { title, year, month, day } = draft.record;
        setDraft({
          ...draft, index, personIds:draft.carryDetails ? draft.personIds : draft.commonPersonIds,
          record:{ ...draft.records[index], ...(draft.carryDetails ? { title, year, month, day } : {}) },
        });
        return;
      }
      setNotice(draft.mode === 'edit' ? '記録を更新しました。' : `${draft.records.length}件を保存しました。`);
      setDraft(null);
    } catch { setError('保存できませんでした。ブラウザーの空き容量を確認して、もう一度お試しください。'); }
    finally { setSaving(false); }
  };

  return <section className="frs" aria-label="人物の記録">
    <p className="frs-preview-note">プレビュー · 選んだファイルはこのブラウザーに保存されます</p>
    {draft ? <form className="frs-editor" onSubmit={save}>
      <button className="frs-back" type="button" disabled={saving} onClick={() => {
        if (draft.mode === 'individual' && !window.confirm('保存していない残りのファイルを取りやめて、記録へ戻りますか？')) return;
        setDraft(null);
        setError('');
      }}>
        <ChevronLeft size={18} aria-hidden="true"/>記録へ戻る
      </button>
      <h2 ref={editorHeading} tabIndex={-1}>{draft.mode === 'add' ? `${draft.records.length}件を追加`
        : draft.mode === 'individual' ? `${draft.index + 1} / ${draft.records.length}件目` : '記録を編集'}</h2>
      {draft.mode === 'add' ? <ul className="frs-draft-media" aria-label="選んだ写真・動画">
        {draft.records.slice(0,6).map(record => <li key={record.id} className="frs-media"><RecordMedia record={record}/></li>)}
        {draft.records.length > 6 && <li className="frs-more-media">ほか{draft.records.length - 6}件</li>}
      </ul> : <div className="frs-media frs-full"><RecordMedia key={draft.record.id} record={draft.record} full/></div>}
      {draft.record?.kind === 'photo' && draft.record.file && <button className="frs-secondary" type="button"
        onClick={() => setCorrectionOpen(true)}><Crop size={17} aria-hidden="true"/>トリミング・補正</button>}
      <RelatedPeoplePicker key={draft.record?.id || 'batch'} center={person} people={people}
        relations={relations} groups={groups} compact={draft.mode !== 'add'}
        selected={draft.personIds} disabled={saving} onChange={personIds => setDraft(current => ({ ...current, personIds }))}/>
      {draft.record && <fieldset className="frs-metadata" disabled={saving}>
        <label>出来事名（任意）<input maxLength={100} value={draft.record.title || ''} onChange={event => changeDetails({title:event.target.value})}/></label>
        <fieldset className="frs-date">
          <legend>年月日（分かる範囲で）</legend>
          <label>年<input type="number" min={1} max={9999} inputMode="numeric" placeholder="例 1983"
            value={draft.record.year || ''} onChange={event => changeDetails(event.target.value ? {year:event.target.value} : {year:'',month:'',day:''})}/></label>
          <label>月<input type="number" min={1} max={12} inputMode="numeric" value={draft.record.month || ''} disabled={!draft.record.year}
            onChange={event => changeDetails({month:event.target.value,day:''})}/></label>
          <label>日<input type="number" min={1} max={draft.record.month ? new Date(Number(draft.record.year) || 2000,Number(draft.record.month),0).getDate() : 31}
            inputMode="numeric" value={draft.record.day || ''} disabled={!draft.record.month} onChange={event => changeDetails({day:event.target.value})}/></label>
        </fieldset>
        <label>キャプション（任意）<textarea maxLength={1000} rows={2} value={draft.record.memo || ''}
          onChange={event => changeDetails({memo:event.target.value})}/></label>
      </fieldset>}
      {draft.mode === 'individual' && draft.index + 1 < draft.records.length && <label className="frs-carry">
        <input type="checkbox" checked={draft.carryDetails} disabled={saving}
          onChange={event => setDraft(current => ({ ...current, carryDetails:event.target.checked }))}/>
        関連する人物・日付・出来事名を次にも使う
      </label>}
      {!draft.personIds.length && <p className="frs-help">関連する人物を1人以上選んでください。</p>}
      {error && <p className="fp-error" role="alert">{error}</p>}
      <div className="frs-save-actions">
        <button className="frs-primary" type="submit" disabled={saving || !draft.personIds.length}>
          {saving ? '保存しています…' : draft.mode === 'add' ? `${draft.records.length}件をそのまま保存`
            : draft.mode === 'individual' ? draft.index + 1 < draft.records.length ? '保存して次へ' : '保存して完了' : '変更を保存する'}
        </button>
        {draft.mode === 'add' && <button className="frs-secondary" type="button" disabled={!draft.personIds.length || saving}
          onClick={beginIndividual}>1件ずつ整える</button>}
      </div>
      <PhotoCorrectionFlow open={correctionOpen} initialFile={draft.record?.file} lightMode awaitCompletion
        title="記録の写真を調整" onClose={() => setCorrectionOpen(false)}
        onComplete={file => { validateFamilyMediaFiles([file]); changeDetails({adjustedFile:file}); }}/>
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
              {record.year ? <small>{dateLabel(record)}</small> : !record.title && !record.memo && <small>未整理</small>}
            </span>
          </button>
        </li>)}
      </ul> : stored && <p className="frs-empty">この人物に関連する記録はまだありません。</p>}
      <p className="frs-private"><LockKeyhole size={15} aria-hidden="true"/>関連する人物を追加しても、公開範囲は変わりません。</p>
    </>}
  </section>;
}
