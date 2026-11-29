import React, { useEffect, useRef, useState } from 'react';
import { Camera, Lock } from 'lucide-react';
import {
  downloadFamilyTimelinePhoto, timelinePhotoAccept, validateTimelinePhotos,
} from './lib/familyTimelinePhotos.js';

function TimelinePhotoImage({ client, photo, file = null }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    let objectUrl;
    const source = file ? Promise.resolve(file) : downloadFamilyTimelinePhoto(client, photo.storage_path);
    source.then(blob => {
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }).catch(() => { if (active) setError(true); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [client, photo.storage_path, file]);
  if (!url) return <span className="fp-timeline-photo-placeholder">{error ? '写真を開けません' : '読み込み中…'}</span>;
  const description = photo.caption || '出来事の写真';
  if (file) return <img src={url} alt={description}/>;
  return <a href={url} target="_blank" rel="noopener noreferrer" aria-label={description + 'を拡大'}>
    <img src={url} alt={description}/>
  </a>;
}

export function FamilyTimelineGallery({ client, photos }) {
  return <div className="fp-timeline-photo-grid">{photos.map(photo =>
    <figure key={photo.id}>
      <TimelinePhotoImage client={client} photo={photo}/>
      {photo.caption && <figcaption>{photo.caption}</figcaption>}
    </figure>
  )}</div>;
}

export function FamilyEventPhotoEditor({ client, event, onSavePhoto, onEditCaption, onRemovePhoto, onClose }) {
  const dialog = useRef(null);
  const [queue, setQueue] = useState([]);
  const [captions, setCaptions] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  const close = () => {
    if (busy) return;
    if ((queue.length || Object.keys(captions).length) &&
      !window.confirm('保存していない写真やキャプションがあります。閉じますか？')) return;
    onClose();
  };
  const selectPhotos = e => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    try {
      validateTimelinePhotos(files);
      setQueue(previous => [...previous, ...files.map(file => ({ id: crypto.randomUUID(), file, caption: '' }))]);
      setError('');
    } catch (cause) { setError(cause.message); }
  };
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      for (const photo of queue) {
        await onSavePhoto(event, photo);
        setQueue(previous => previous.filter(item => item.id !== photo.id));
      }
    } catch { setError('一部の写真を保存できませんでした。画面に残っている写真はもう一度保存できます。'); }
    finally { setBusy(false); }
  };
  const editCaption = async photo => {
    setBusy(true);
    setError('');
    try {
      await onEditCaption(photo, captions[photo.id]);
      clearCaption(photo.id);
    } catch { setError('キャプションを保存できませんでした。もう一度お試しください。'); }
    finally { setBusy(false); }
  };
  const clearCaption = id => setCaptions(previous => {
    const next = { ...previous };
    delete next[id];
    return next;
  });
  const remove = async photo => {
    if (!window.confirm('この写真を削除しますか？ 年表と思い出の両方から削除されます。')) return;
    setBusy(true);
    setError('');
    try { await onRemovePhoto(photo); clearCaption(photo.id); }
    catch { setError('写真を削除できませんでした。もう一度お試しください。'); }
    finally { setBusy(false); }
  };
  return <dialog className="fp-event-photo-dialog" ref={dialog} aria-labelledby="fp-event-photo-title"
    onCancel={e => { e.preventDefault(); close(); }}>
    <header>
      <button type="button" onClick={close} disabled={busy}>← 戻る</button>
      <h2 id="fp-event-photo-title">{event.label}の写真</h2>
    </header>
    <p className="fp-event-photo-privacy"><Lock aria-hidden="true"/>登録した人だけが見られます</p>
    <label className="fp-event-photo-picker"><Camera aria-hidden="true"/>写真を選ぶ
      <input type="file" accept={timelinePhotoAccept} multiple onChange={selectPhotos} disabled={busy}/>
    </label>
    {error && <p className="fp-error" role="alert">{error}</p>}
    {queue.length > 0 && <section className="fp-event-photo-edit-list" aria-label="保存前の写真">
      {queue.map((photo, index) => <div className="fp-event-photo-edit-row" key={photo.id}>
        <TimelinePhotoImage client={client} photo={photo} file={photo.file}/>
        <div>
          <label>写真{index + 1}のキャプション（任意）
            <input type="text" value={photo.caption} maxLength={240} disabled={busy} onChange={e => {
              setQueue(previous => previous.map(item => item.id === photo.id ? { ...item, caption: e.target.value } : item));
            }}/>
          </label>
          <button type="button" disabled={busy} onClick={() =>
            setQueue(previous => previous.filter(item => item.id !== photo.id))}>選択を外す</button>
        </div>
      </div>)}
      <button className="fp-primary" type="button" onClick={save} disabled={busy}>{busy ? '保存中…' : `${queue.length}枚の写真を保存する`}</button>
    </section>}
    {event.photos.length > 0 && <section className="fp-event-photo-edit-list" aria-label="保存した写真">
      <h3>保存した写真</h3>
      {event.photos.map((photo, index) => <div className="fp-event-photo-edit-row" key={photo.id}>
        <TimelinePhotoImage client={client} photo={photo}/>
        <div>
          <label>保存した写真{index + 1}のキャプション
            <input type="text" value={captions[photo.id] ?? photo.caption} maxLength={240} disabled={busy}
              onChange={e => setCaptions(previous => ({ ...previous, [photo.id]: e.target.value }))}/>
          </label>
          {Object.hasOwn(captions, photo.id) && <button type="button" disabled={busy} onClick={() => editCaption(photo)}>キャプションを保存</button>}
          <button type="button" disabled={busy} onClick={() => remove(photo)}>写真を削除</button>
        </div>
      </div>)}
    </section>}
  </dialog>;
}

export function formatTimelinePhotoUsage(bytes) {
  if (bytes < 1000) return bytes + ' B';
  const megabytes = bytes >= 1_000_000;
  return new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 1 }).format(bytes / (megabytes ? 1_000_000 : 1000))
    + (megabytes ? ' MB' : ' KB');
}
