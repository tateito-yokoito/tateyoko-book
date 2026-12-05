import React, { useEffect, useRef, useState } from 'react';
import { Camera, Lock } from 'lucide-react';
import {
  downloadFamilyTimelinePhoto, timelineAssetType, timelinePhotoAccept, validateTimelinePhotos,
  TIMELINE_ATTACHMENT_LIMIT, TIMELINE_ATTACHMENT_LIMIT_ERROR, timelineAttachmentLimitMessage,
} from './lib/familyTimelinePhotos.js';

function TimelinePhotoImage({ client, photo, file = null }) {
  const isVideo = photo.asset_type === 'video';
  const [play, setPlay] = useState(false);
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    if (isVideo && !file && !play) return;
    let active = true;
    let objectUrl;
    const source = file ? Promise.resolve(file) : downloadFamilyTimelinePhoto(client, photo.id);
    source.then(blob => {
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }).catch(() => { if (active) setError(true); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [client, photo.id, file, isVideo, play]);
  if (isVideo && !file && !play) return <button className="fp-timeline-video-open" type="button" onClick={() => setPlay(true)}>動画を開く</button>;
  if (!url) return <span className="fp-timeline-photo-placeholder">{error ? 'ファイルを開けません' : '読み込み中…'}</span>;
  if (isVideo) return <div className="fp-timeline-video">
    <video src={url} controls playsInline preload="metadata" aria-label={photo.caption || '出来事の動画'}/>
    {!file && <a href={url} download>動画をダウンロード</a>}
  </div>;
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

export function timelineMediaSummary(photos, videos) {
  return [photos ? `写真 ${photos}枚` : '', videos ? `動画 ${videos}本` : ''].filter(Boolean).join('・');
}

export function TimelineAttachmentPicker({ client, queue, onChange, busy, savedCount = 0 }) {
  const [error, setError] = useState('');
  const attachmentCount = savedCount + queue.length;
  const isFull = attachmentCount >= TIMELINE_ATTACHMENT_LIMIT;
  const select = event => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    try {
      validateTimelinePhotos(files, attachmentCount);
      onChange([...queue, ...files.map(file => ({ id:crypto.randomUUID(), file, caption:'', asset_type:timelineAssetType(file) }))]);
      setError('');
    } catch (cause) { setError(cause.message); }
  };
  return <div className="fp-timeline-attachment-picker">
    <p className="fp-event-photo-privacy"><Lock aria-hidden="true"/>登録した人だけが見られます</p>
    <p className="fp-event-photo-limit">写真・動画 合計 {attachmentCount} / {TIMELINE_ATTACHMENT_LIMIT}件{isFull && '（上限）'}</p>
    <label className="fp-event-photo-picker" aria-disabled={busy || isFull}><Camera aria-hidden="true"/>写真・動画を選ぶ
      <input type="file" accept={timelinePhotoAccept} multiple onChange={select} disabled={busy || isFull}/>
    </label>
    {error && <p className="fp-error" role="alert">{error}</p>}
    {queue.length > 0 && <section className="fp-event-photo-edit-list" aria-label="保存前の添付">
      {queue.map((photo, index) => <div className="fp-event-photo-edit-row" key={photo.id}>
        <TimelinePhotoImage client={client} photo={photo} file={photo.file}/>
        <div>
          <label>{index + 1}件目のキャプション（任意）
            <input type="text" value={photo.caption} maxLength={240} disabled={busy} onChange={event =>
              onChange(queue.map(item => item.id === photo.id ? { ...item, caption:event.target.value } : item))}/>
          </label>
          <button type="button" disabled={busy} onClick={() => { setError(''); onChange(queue.filter(item => item.id !== photo.id)); }}>選択を外す</button>
        </div>
      </div>)}
    </section>}
  </div>;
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
      !window.confirm('保存していない添付やキャプションがあります。閉じますか？')) return;
    onClose();
  };
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      for (const photo of queue) {
        await onSavePhoto(event, photo);
        setQueue(previous => previous.filter(item => item.id !== photo.id));
      }
    } catch (cause) {
      setError(cause.code === TIMELINE_ATTACHMENT_LIMIT_ERROR ? timelineAttachmentLimitMessage
        : '一部の添付を保存できませんでした。画面に残っているファイルはもう一度保存できます。');
    }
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
    if (!window.confirm('この添付を削除しますか？ 年表と思い出の両方から削除されます。')) return;
    setBusy(true);
    setError('');
    try { await onRemovePhoto(photo); clearCaption(photo.id); }
    catch { setError('添付を削除できませんでした。もう一度お試しください。'); }
    finally { setBusy(false); }
  };
  return <dialog className="fp-event-photo-dialog" ref={dialog} aria-labelledby="fp-event-photo-title"
    onCancel={e => { e.preventDefault(); close(); }}>
    <header>
      <button type="button" onClick={close} disabled={busy}>← 戻る</button>
      <h2 id="fp-event-photo-title">{event.label}の写真・動画</h2>
    </header>
    <TimelineAttachmentPicker client={client} queue={queue} onChange={setQueue} busy={busy} savedCount={event.photos.length}/>
    {error && <p className="fp-error" role="alert">{error}</p>}
    {queue.length > 0 && <button className="fp-primary" type="button" onClick={save} disabled={busy}>{busy ? '保存中…' : `${queue.length}件の添付を保存する`}</button>}
    {event.photos.length > 0 && <section className="fp-event-photo-edit-list" aria-label="保存した添付">
      <h3>保存した添付</h3>
      {event.photos.map((photo, index) => <div className="fp-event-photo-edit-row" key={photo.id}>
        <TimelinePhotoImage client={client} photo={photo}/>
        <div>
          <label>保存した添付{index + 1}件目のキャプション
            <input type="text" value={captions[photo.id] ?? photo.caption} maxLength={240} disabled={busy}
              onChange={e => setCaptions(previous => ({ ...previous, [photo.id]: e.target.value }))}/>
          </label>
          {Object.hasOwn(captions, photo.id) && <button type="button" disabled={busy} onClick={() => editCaption(photo)}>キャプションを保存</button>}
          <button type="button" disabled={busy} onClick={() => remove(photo)}>添付を削除</button>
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
