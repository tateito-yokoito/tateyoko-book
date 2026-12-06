import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import RecordMedia from './FamilyRecordMedia.jsx';
import './family-record-shelf.css';

export default function FamilyRecordPicker({ store, personId, excludedIds, max, onAdd, onClose, kind = null, onlyRelated = false, bookReuse = false }) {
  const dialog = useRef(null);
  const title = useId();
  const [records, setRecords] = useState(null);
  const [failed, setFailed] = useState(false);
  const [relatedOnly, setRelatedOnly] = useState(true);
  const [selected, setSelected] = useState([]);
  const [saving,setSaving]=useState(false);
  const [saveError,setSaveError]=useState('');

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([store.load(),bookReuse ? store.bookUseOptions() : null]).then(([rows,approved])=>{
      if(!active) return;
      const ids=approved ? new Set(approved) : null;
      setRecords(ids ? rows.filter(row=>ids.has(row.id)) : rows);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [store,bookReuse]);

  const visible = records?.filter(record => (!kind || record.kind===kind)
    && (!relatedOnly || record.personIds.includes(personId)));
  const add=async()=>{
    setSaving(true);setSaveError('');
    try { await onAdd(selected.map(id=>records.find(record=>record.id===id))); }
    catch (error) { setSaveError(error.message || 'この記録を添えられませんでした。'); }
    finally {setSaving(false);}
  };
  return <dialog className="fp-event-photo-dialog frs frs-picker" ref={dialog} aria-labelledby={title}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header>
      <button type="button" onClick={onClose}><ChevronLeft size={16} aria-hidden="true"/>戻る</button>
      <h2 id={title}>記録から選ぶ</h2>
    </header>
    {!onlyRelated && <div className="frs-people-controls" aria-label="表示する記録">
      <button type="button" aria-pressed={relatedOnly} onClick={() => setRelatedOnly(true)}>この人物の記録</button>
      <button type="button" aria-pressed={!relatedOnly} onClick={() => setRelatedOnly(false)}>すべての記録</button>
    </div>}
    {failed ? <p className="fp-error" role="alert">記録を読み込めませんでした。開き直してください。</p>
      : !records ? <p className="frs-help" role="status">記録を読み込んでいます…</p>
      : !visible.length ? <p className="frs-empty">{bookReuse ? 'この人物の記録に、BOOKに使える写真がありません。' : '選べる記録がありません。'}</p>
      : <ul className="frs-grid">
        {visible.map((record,index) => {
          const attached = excludedIds.has(record.id);
          const checked = selected.includes(record.id);
          const label = record.title || record.memo || (record.kind === 'video' ? '動画' : '写真') + ' ' + (index + 1);
          return <li key={record.id}>
            <label className="frs-tile frs-picker-tile">
              <span className="frs-media"><RecordMedia record={record} loadMedia={store.loadMedia}/></span>
              <span className="frs-caption"><strong>{label}</strong>{attached && <small>添付済み</small>}</span>
              <input type="checkbox" aria-label={label} checked={checked || attached}
                disabled={attached || (!checked && selected.length >= max)}
                onChange={event => setSelected(current => event.target.checked
                  ? [...current,record.id] : current.filter(id => id !== record.id))}/>
            </label>
          </li>;
        })}
      </ul>}
    {saveError && <p className="fp-error" role="alert">{saveError}</p>}
    <footer className="frs-picker-actions">
      <button className="frs-primary" type="button" disabled={!selected.length || saving}
        onClick={add}>
        {selected.length ? `${selected.length}件を選ぶ` : '添える記録を選んでください'}
      </button>
    </footer>
  </dialog>;
}
