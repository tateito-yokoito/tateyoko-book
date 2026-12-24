import React, { useEffect, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { studioPreparationTitle } from '../StudioPreparationNotice.jsx';
import { timelinePhotoAccept, validateFamilyMediaFiles } from '../lib/familyTimelinePhotos.js';

export default function StudioRecordIntake({ intake, personId, initialFiles, editable }) {
  const [items,setItems] = useState(null);
  const [queue,setQueue] = useState([]);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const [notice,setNotice] = useState('');

  function select(files) {
    if (!files?.length) return;
    setError('');
    setNotice('');
    try {
      const normalized=files.map(file=>{
        const type=file.type.split(';')[0].trim().toLowerCase();
        return type===file.type?file:new File([file],file.name,{type,lastModified:file.lastModified});
      });
      validateFamilyMediaFiles(normalized);
      setQueue(normalized.map(file => ({file,id:crypto.randomUUID()})));
    } catch (cause) { setError(cause.message); }
  }

  useEffect(() => { if (editable) select(initialFiles); }, [editable,initialFiles]);
  useEffect(() => {
    let active=true;
    intake.load(personId).then(rows=>{if(active)setItems(rows);})
      .catch(()=>{if(active)setError('お預かりした記録を読み込めませんでした。');});
    return ()=>{active=false;};
  },[intake,personId,attempt]);

  async function save() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      for (const item of queue) {
        const saved=await intake.save(personId,item.id,item.file);
        setItems(rows=>[saved,...rows.filter(row=>row.id!==saved.id)]);
        setQueue(rows=>rows.filter(row=>row.id!==item.id));
      }
      setNotice('写真・動画をお預かりしました。');
    } catch (cause) { setError(cause.message || 'お預かりできませんでした。'); }
    finally { setBusy(false); }
  }

  return <section className="frs-studio-intake" aria-label="お届けする記録">
    <h3>{studioPreparationTitle}</h3>
    <p className="frs-help">お預かりした写真・動画は、BOOKと一緒にご本人へお届けします。</p>
    <p className="frs-help">お渡し前は非公開で、お渡し後はまずご本人だけが見られます。</p>
    {editable && <label className="frs-primary frs-file"><ImagePlus size={19} aria-hidden="true"/>写真・動画を選ぶ
      <input type="file" accept={timelinePhotoAccept} multiple disabled={busy || !items}
        onChange={event=>{select(Array.from(event.target.files || []));event.target.value='';}}
        aria-label="お渡しする写真・動画を選ぶ"/>
    </label>}
    {queue.length>0 && <>
      <ul>{queue.map(({id,file})=><li key={id}>{file.name}</li>)}</ul>
      <button type="button" className="frs-primary" disabled={busy || !items} onClick={save}>
        {busy?'お預かりしています…':'選んだ写真・動画を預ける'}
      </button>
    </>}
    {error && <p role="alert" className="fp-error">{error}</p>}
    {notice && <p role="status" className="frs-notice">{notice}</p>}
    {!items && error && <button type="button" className="frs-secondary" onClick={()=>{setError('');setAttempt(attempt+1);}}>もう一度読み込む</button>}
    {items?.length>0 && <ul aria-label="お預かりした写真・動画">{items.map(item=><li key={item.id}>
      <span>{item.kind==='video'?'動画':'写真'}</span> {item.title}
    </li>)}</ul>}
  </section>;
}
