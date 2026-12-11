import { familyStorageFullMessage } from './lib/familyStorage.js';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, Crop, ImagePlus, LockKeyhole } from 'lucide-react';
import { PhotoCorrectionFlow } from './App.jsx';
import { PartialDateFields } from './PersonDateFields.jsx';
import { orderRecordPeople } from './lib/familyRecordPeople.js';
import { timelineAssetType, timelinePhotoAccept, validateFamilyMediaFiles } from './lib/familyTimelinePhotos.js';
import { loadPreviewRecords, savePreviewRecords } from './lib/familyRecordsPreviewStore.js';
import RecordMedia from './FamilyRecordMedia.jsx';
import FamilyRecordSharing, { RecordScopeIcon, recordScopeLabels } from './FamilyRecordSharing.jsx';
import './family-record-shelf.css';

const recordTitleLimit = 100;

const previewStore = {
  load:loadPreviewRecords,
  async save(records) {
    await savePreviewRecords(records);
    return records;
  },
};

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

export default function FamilyRecordShelf({ person, people, relations = [], groups = [], timelineEvents = [], onTimelineChanged, initialRecordId, initialUpload, samples = [], store = previewStore }) {
  const [stored, setStored] = useState(null);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [correctionFile, setCorrectionFile] = useState(null);
  const [openingCorrection, setOpeningCorrection] = useState(false);
  const [pageScope, setPageScope] = useState(null);
  const [pageDraft, setPageDraft] = useState(null);
  const [reading, setReading] = useState(null);
  const editorHeading = useRef(null);
  const consumedUpload = useRef(null);
  const editorMode = draft?.mode;
  const editorIndex = draft?.index;

  useEffect(() => {
    if (!editorMode || !editorHeading.current) return;
    editorHeading.current.focus({ preventScroll:true });
    editorHeading.current.scrollIntoView({ block:'start' });
  }, [editorMode, editorIndex]);

  useEffect(() => {
    let active = true;
    Promise.all([store.load(),store.contextual ? store.settings() : null]).then(([rows,settings]) => {
      if (!active) return;
      setStored(rows); setPageScope(settings);
      if (initialRecordId) {
        const record = rows.find(row => row.id === initialRecordId && row.personIds.includes(person.id));
        if (record) setReading(record);
        else setError('この記録を開けませんでした。');
      }
    }).catch(() => {
      if (active) setError('記録を読み込めませんでした。画面を開き直して、もう一度お試しください。');
    });
    return () => { active = false; };
  }, [store, initialRecordId, person.id]);

  const record = draft?.record;
  const hasTimelineDate = Boolean(record?.title?.trim() && Number.isInteger(Number(record.year))
    && Number(record.year) >= 1 && Number(record.year) <= 9999);
  const canSetTimeline = record && (!record.timelinePersonId || record.timelinePersonId === person.id);
  const selectedEvent = draft?.selectedEvent;
  const matchesSelectedEvent = Boolean(record && selectedEvent
    && (record.title || '').trim() === selectedEvent.title.trim()
    && ['year','month','day'].every(part => Number(record[part] || 0) === Number(selectedEvent[part] || 0)));
  const showOnTimeline = matchesSelectedEvent || (record?.showOnTimeline
    ?? (draft?.mode === 'individual' || record?.timelinePersonId === person.id));

  const records = [...new Map([...samples, ...(stored || [])].map(record => [record.id, record])).values()]
    .filter(record => record.personIds.includes(person.id))
    .sort((a,b) => b.createdAt.localeCompare(a.createdAt) || (a.position || 0) - (b.position || 0));

  const beginUpload = useCallback((files, initialPeople) => {
    if (!files.length) return;
    setError('');
    setNotice('');
    try {
      validateFamilyMediaFiles(files);
      const createdAt = new Date().toISOString();
      setDraft({
        mode:'add', personIds:initialPeople, sharing:pageScope && {scope:pageScope.scope,groupIds:pageScope.groupIds,individual:false},
        records:files.map((file, position) => ({
          id:crypto.randomUUID(), file, kind:timelineAssetType(file), createdAt, position,
        })),
      });
    } catch (cause) { setError(cause.message); }
  }, [pageScope]);

  useEffect(() => {
    if (!stored || !initialUpload || consumedUpload.current === initialUpload) return;
    consumedUpload.current = initialUpload;
    beginUpload(initialUpload.files, []);
  }, [stored, initialUpload, beginUpload]);

  const pick = event => {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = '';
    beginUpload(files, [person.id]);
  };

  const edit = async record => {
    setError('');
    setNotice('');
    if (record.canEdit === false) { setReading(record); return; }
    setSaving(true);
    try {
      const editable = store.forEdit ? await store.forEdit(record) : record;
      setDraft({ mode:'edit', personIds:editable.personIds, record:editable, sharing:editable.sharing });
    } catch {
      setError('記録を開けませんでした。もう一度お試しください。');
    } finally { setSaving(false); }
  };

  const removeRecord = async () => {
    if (saving || draft?.mode!=='edit' || !store.remove) return;
    if (!window.confirm('この記録をすべての人物ページから削除しますか？ BOOKに添えた写真は、BOOK側に残ります。')) return;
    setError('');setSaving(true);
    try {
      await store.remove(draft.record.id);
      onTimelineChanged?.();
      setStored(rows=>(rows||[]).filter(row=>row.id!==draft.record.id));
      setDraft(null);
      setNotice('記録を削除しました。');
    } catch {setError('記録を削除できませんでした。もう一度お試しください。');}
    finally {setSaving(false);}
  };
  const savePageScope = async () => {
    const broadens = pageDraft.scope==='tree' && pageScope.scope!=='tree'
      || pageDraft.scope==='group' && (pageScope.scope==='private'
        || (pageScope.scope==='group' && pageDraft.groupIds.some(id=>!pageScope.groupIds.includes(id))));
    if (broadens && !window.confirm('この人物ページにある記録の表示範囲が広がります。写真・動画自体の共有範囲までが上限です。続けますか？')) return;
    setSaving(true);
    setError('');
    try {
      await store.saveSettings(pageDraft);
      setPageDraft(null);
      const [rows,settings] = await Promise.all([store.load(),store.settings()]);
      setStored(rows);
      setPageScope(settings);
    } catch { setError('記録の基本共有範囲を更新できませんでした。画面を開き直してご確認ください。'); }
    finally { setSaving(false); }
  };

  const beginIndividual = () => setDraft(current => ({
    ...current, mode:'individual', index:0, record:current.records[0], savedCount:0,
  }));

  const finishIndividualItem = savedCount => {
    const index = draft.index + 1;
    if (index < draft.records.length) {
      setDraft({
        ...draft, index, record:draft.records[index], savedCount,
        sharing:pageScope && {scope:pageScope.scope, groupIds:pageScope.groupIds, individual:false},
        sharingChanged:false, eventTitleShortened:false, selectedEvent:null,
      });
      return;
    }
    setNotice(savedCount ? `${savedCount}件を保存しました。` : '保存せずに終了しました。');
    setDraft(null);
  };

  const skipIndividualItem = () => {
    if (draft.mode !== 'individual' || saving || openingCorrection || correctionFile) return;
    setError('');
    finishIndividualItem(draft.savedCount);
  };

  const changeDetails = patch => setDraft(current => ({ ...current, record:{ ...current.record, ...patch } }));
  const useTimelineEvent = id => {
    const event = timelineEvents.find(item => item.id === id);
    if (!event) return;
    const { year, month, day } = event;
    const title = Array.from(event.label);
    const selectedEvent = {
      title:title.slice(0,recordTitleLimit).join(''),
      year:year || '', month:year && month || '', day:year && month && day || '',
    };
    setDraft(current => ({
      ...current, dateSelection:(current.dateSelection || 0) + 1, selectedEvent,
      eventTitleShortened:title.length > recordTitleLimit,
      record:{ ...current.record, ...selectedEvent },
    }));
  };

  const openCorrection = async () => {
    setOpeningCorrection(true);
    setError('');
    try {
      setCorrectionFile(draft.record.file || await store.loadOriginal(draft.record));
    } catch {
      setError('元の写真を読み込めませんでした。もう一度お試しください。');
    } finally {
      setOpeningCorrection(false);
    }
  };

  const save = async event => {
    event.preventDefault();
    if (!draft.personIds.length || saving) return;
    const displayOnTimeline = hasTimelineDate && showOnTimeline;
    if (canSetTimeline && displayOnTimeline && !draft.personIds.includes(person.id)) {
      setError('年表に表示するには、このページの人物を「関連する人物」に追加してください。');
      return;
    }
    const changed = draft.sharingChanged;
    if (draft.mode==='edit' && changed && !window.confirm('この写真・動画自体の共有範囲を変更します。紐づいているすべての人物ページに反映されます。保存しますか？')) return;
    const saveSharing = draft.mode==='edit' && !changed ? undefined : draft.sharing;
    setError('');
    setSaving(true);
    try {
      const updates = draft.mode === 'add'
        ? draft.records.map(record => ({ ...record, personIds:draft.personIds }))
        : [{ ...draft.record, personIds:draft.personIds, title:(draft.record.title || '').trim(), memo:(draft.record.memo || '').trim() }];
      const saved = await store.save(updates.map(item => ({
        ...item, saveSharing, showOnTimeline:undefined,
        ...(canSetTimeline && {
          displayOnTimeline,
          timelinePersonId:displayOnTimeline ? person.id : null,
        }),
      })));
      onTimelineChanged?.();
      if (store.contextual) {
        try { setStored(await store.load()); }
        catch { setError('記録は保存しました。一覧を表示するには画面を開き直してください。'); }
      } else setStored(previous => [...previous.filter(record => !saved.some(update => update.id === record.id)), ...saved]);
      if (draft.mode === 'individual') {
        finishIndividualItem(draft.savedCount + 1);
        return;
      }
      setNotice(draft.mode === 'edit' ? '記録を更新しました。' : `${draft.records.length}件を保存しました。`);
      setDraft(null);
    } catch (cause) {
      if (cause.code==='40001' && store.contextual) {
        const latest = await store.settings().catch(()=>null);
        if (latest) {
          setPageScope(latest);
          setDraft(current=>({ ...current, sharing:{scope:latest.scope,groupIds:latest.groupIds,individual:false} }));
        }
        setError('登録元の共有範囲が変わりました。表示された範囲を確認して、もう一度保存してください。');
      } else setError(cause.message === familyStorageFullMessage ? familyStorageFullMessage
        : '記録を保存できませんでした。選んだ内容はこの画面に残っています。もう一度お試しください。');
    }
    finally { setSaving(false); }
  };

  return <section className="frs" aria-label="人物の記録">
    {store === previewStore && <p className="frs-preview-note">プレビュー · 選んだファイルはこのブラウザーに保存されます</p>}
    {reading ? <section className="frs-editor">
      <button type="button" className="frs-back" onClick={() => setReading(null)}><ChevronLeft size={18} aria-hidden="true"/>記録へ戻る</button>
      <h2>{reading.title || (reading.kind==='video' ? '記録の動画' : '記録の写真')}</h2>
      <div className="frs-media frs-full"><RecordMedia record={reading} loadMedia={store.loadMedia} full/></div>
      {reading.memo && <p>{reading.memo}</p>}
      <p className="frs-help">{dateLabel(reading)}</p>
    </section> : draft ? <form className="frs-editor" onSubmit={save}>
      <button className="frs-back" type="button" disabled={saving || openingCorrection} onClick={() => {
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
      </ul> : <div className="frs-media frs-full"><RecordMedia key={draft.record.id} record={draft.record} loadMedia={store.loadMedia} full/></div>}
      {draft.record?.kind === 'photo' && (draft.record.file || store.loadOriginal) && <button className="frs-secondary" type="button"
        disabled={saving || openingCorrection} onClick={openCorrection}><Crop size={17} aria-hidden="true"/>トリミング・補正</button>}
      <RelatedPeoplePicker key={draft.record?.id || 'batch'} center={person} people={people}
        relations={relations} groups={groups} compact={draft.mode !== 'add'}
        selected={draft.personIds} disabled={saving} onChange={personIds => setDraft(current => ({ ...current, personIds }))}/>
      {draft.record && <fieldset className="frs-metadata" disabled={saving}>
        <label>出来事名（任意）<input maxLength={recordTitleLimit} value={draft.record.title || ''} onChange={event => changeDetails({title:event.target.value})}/></label>
        {timelineEvents.length > 0 && <label className="frs-event-picker">
          <select aria-label="年表から選ぶ" value="" onChange={event => useTimelineEvent(event.target.value)}>
            <option value="" disabled>年表から選ぶ</option>
            {timelineEvents.map(event => <option key={event.id} value={event.id}>
              {[dateLabel(event), event.label].filter(Boolean).join('　')}
            </option>)}
          </select>
          <small>選んだ出来事名と日付は、この記録の共有範囲で表示されます。</small>
          {draft.eventTitleShortened && <small>年表の出来事名が長いため、先頭の100文字を入力しました。</small>}
        </label>}
        <PartialDateFields key={`${draft.record.id}:${draft.dateSelection || 0}`} label="年月日（分かる範囲で）" prefix="event"
          minYear={1} maxYear={9999} sequential
          value={{ event_year:draft.record.year, event_month:draft.record.month, event_day:draft.record.day }}
          onChange={({ event_year:year, event_month:month, event_day:day }) => changeDetails({ year, month, day })}/>
        {canSetTimeline && (hasTimelineDate || matchesSelectedEvent) && <label className="frs-timeline-option">
          <input type="checkbox" checked={showOnTimeline} disabled={matchesSelectedEvent}
            onChange={event => changeDetails({showOnTimeline:event.target.checked})}/>
          年表に表示する
        </label>}
        {canSetTimeline && matchesSelectedEvent && !hasTimelineDate && <small className="frs-help">
          この写真・動画を年表にも表示するには、年の入力が必要です。
        </small>}
        <label>キャプション（任意）<textarea maxLength={1000} rows={2} value={draft.record.memo || ''}
          onChange={event => changeDetails({memo:event.target.value})}/></label>
      </fieldset>}
      {draft.sharing && <details className="frs-sharing-details">
        <summary><RecordScopeIcon scope={draft.sharing.scope}/> {draft.mode==='edit' ? '写真・動画の共有範囲' : '保存時の共有範囲'} · {recordScopeLabels[draft.sharing.scope]}</summary>
        <FamilyRecordSharing label="写真・動画自体の共有範囲" value={draft.sharing} groups={pageScope.groups}
          help={draft.mode==='edit' ? '変更は、紐づいているすべての人物ページに反映されます。'
            : '初期候補は登録元の人物ページの設定です。写真・動画ごとに変更できます。'}
          onChange={sharing => setDraft(current=>({ ...current, sharing:{...sharing,individual:true},sharingChanged:true }))}
          saving={saving}/>
      </details>}
      {!draft.personIds.length && <p className="frs-help">関連する人物を1人以上選んでください。</p>}
      {error && <p className="fp-error" role="alert">{error}</p>}
      {draft.mode === 'individual' && <button className="frs-secondary frs-skip" type="button"
        disabled={saving || openingCorrection || Boolean(correctionFile)} onClick={skipIndividualItem}>
        {draft.record.kind === 'video' ? 'この動画は' : 'この1枚は'}保存せず{draft.index + 1 < draft.records.length ? '次へ' : '終了'}
      </button>}
      <div className="frs-save-actions">
        <button className="frs-primary" type="submit" disabled={saving || openingCorrection || !draft.personIds.length || (draft.sharing?.scope==='group' && !draft.sharing.groupIds.length)}>
          {saving ? '保存しています…' : draft.mode === 'add' ? `${draft.records.length}件をそのまま保存`
            : draft.mode === 'individual' ? draft.index + 1 < draft.records.length ? '保存して次へ' : '保存して完了' : '変更を保存する'}
        </button>
        {draft.mode==='edit' && store.remove && <button type="button" className="frs-secondary"
          disabled={saving} onClick={removeRecord}>記録を削除する</button>}
        {draft.mode === 'add' && <button className="frs-secondary" type="button" disabled={!draft.personIds.length || saving}
          onClick={beginIndividual}>1件ずつ整える</button>}
      </div>
      <PhotoCorrectionFlow open={Boolean(correctionFile)} initialFile={correctionFile} lightMode awaitCompletion
        title="記録の写真を調整" onClose={() => setCorrectionFile(null)}
        onComplete={file => { validateFamilyMediaFiles([file]); changeDetails({adjustedFile:file}); }}/>
    </form> : <>
      <div className="frs-toolbar">
        <h2>記録</h2>
        {pageScope && <button type="button" className="frs-scope-button"
          aria-label={`記録の基本共有範囲 · ${recordScopeLabels[pageScope.scope]}`}
          onClick={() => setPageDraft(pageDraft ? null : pageScope)}><RecordScopeIcon scope={pageScope.scope}/></button>}
        <label className="frs-primary frs-file"><ImagePlus size={19} aria-hidden="true"/>写真・動画を追加
          <input type="file" accept={timelinePhotoAccept} multiple onChange={pick} disabled={!stored || saving}
            aria-label="写真・動画を追加"/>
        </label>
      </div>
      {pageDraft && <FamilyRecordSharing label="この人物ページの基本共有範囲"
        scopeLegend={null}
        value={pageDraft} onChange={setPageDraft} groups={pageScope.groups} canEdit={pageScope.canEdit}
        onSave={savePageScope} onClose={() => setPageDraft(null)} saving={saving}/>}
      <p className="frs-help">年代やメモは、あとから追加できます。</p>
      {notice && <p className="frs-notice" role="status">{notice}</p>}
      {error && <p className="fp-error" role="alert">{error}</p>}
      {records.length > 0 ? <ul className="frs-grid">
        {records.map((record, index) => <li key={record.id}>
          <button type="button" className="frs-tile" onClick={() => edit(record)} disabled={!stored || saving}
            aria-label={`${record.title || `未整理の${record.kind === 'video' ? '動画' : '写真'} ${index + 1}`}を${record.canEdit===false ? '見る' : '編集'}${record.individualScope ? '（個別設定・'+recordScopeLabels[record.individualScope]+'）' : ''}`}>
            <span className="frs-media"><RecordMedia record={record} loadMedia={store.loadMedia}/></span>
            <span className="frs-caption">
              {record.individualScope && <span className="frs-item-scope" role="img"
                aria-label={`個別設定 · ${recordScopeLabels[record.individualScope]}`}><RecordScopeIcon scope={record.individualScope} size={15}/></span>}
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
