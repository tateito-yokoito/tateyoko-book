import React, { useEffect, useId, useRef, useState } from 'react';
import { openFamilyVideo } from './lib/familyVideoPlayback.js';
import { useFamilyMedia, useFamilyVideoPoster, useVisibleFamilyMedia } from './lib/useFamilyMedia.js';
import { Camera, ChevronLeft, ChevronRight, Image, Lock, Play } from 'lucide-react';
import { PhotoCorrectionFlow } from './App.jsx';
import FamilyRecordSharing, { RecordScopeIcon, recordScopeLabels } from './FamilyRecordSharing.jsx';
import {
  downloadFamilyTimelinePhoto, timelineAssetType, timelinePhotoAccept, validateTimelinePhotos,
  TIMELINE_ATTACHMENT_LIMIT, TIMELINE_ATTACHMENT_LIMIT_ERROR, timelineAttachmentLimitMessage,
} from './lib/familyTimelinePhotos.js';

const FamilyRecordPicker = React.lazy(() => import('./FamilyRecordPicker.jsx'));

function timelineMediaKey(photo, mediaScope) {
  return photo.record ? JSON.stringify(['record',mediaScope,photo.record.id,photo.record.adjustmentId])
    : JSON.stringify(['timeline',photo.id,photo.storage_path]);
}

function openTimelineStream(client, photo) {
  if (photo.record) return photo.openRecordVideo?.(photo.record);
  return openFamilyVideo(client, {kind:'timeline',id:photo.id});
}

function useTimelineMediaUrl(client, photo, file, enabled, loadRecord, streamVideo, mediaCache, mediaScope) {
  const record = photo.record;
  return useFamilyMedia({
    id:photo.id,
    revision:record?.adjustmentId || photo.storage_path,
    file, enabled, loaderScope:loadRecord || client,
    load:record && loadRecord ? () => loadRecord(record) : () => downloadFamilyTimelinePhoto(client, photo.id),
    cache:photo.asset_type === 'video' ? undefined : mediaCache,
    cacheKey:timelineMediaKey(photo, mediaScope),
    openStream:streamVideo && !file ? () => openTimelineStream(client, photo) : null,
  });
}

function PendingTimelineMedia({ client, photo, file = photo.file || null, loadRecord = photo.loadRecord }) {
  const isVideo = photo.asset_type === 'video';
  const [play, setPlay] = useState(false);
  const { url, error, retry, handlePlaybackError } = useTimelineMediaUrl(client, photo, file,
    !isVideo || Boolean(file) || play, loadRecord, isVideo);
  if (isVideo && !file && !play) return <button className="fp-timeline-video-open" type="button" onClick={() => setPlay(true)}>動画を開く</button>;
  if (error) return <button type="button" className="fp-timeline-video-open" onClick={retry}>もう一度試す</button>;
  if (!url) return <span className="fp-timeline-photo-placeholder">読み込み中…</span>;
  if (isVideo) return <div className="fp-timeline-video">
    <video src={url} controls playsInline preload="metadata" onError={handlePlaybackError} aria-label={photo.caption || '出来事の動画'}/>
    {!file && <a href={url} download>動画をダウンロード</a>}
  </div>;
  return <img src={url} alt={photo.caption || '出来事の写真'} onError={handlePlaybackError}/>;
}

function TimelineThumbnail({ client, photo, mediaCache, mediaScope, showStatus = false }) {
  const tile = useRef(null);
  const visible = useVisibleFamilyMedia(tile);
  const isVideo = photo.asset_type === 'video';
  const { url, error, handlePlaybackError } = useTimelineMediaUrl(client, photo, photo.file,
    visible && !isVideo, photo.loadRecord, false, mediaCache, mediaScope);
  const poster = useFamilyVideoPoster({
    enabled:visible && isVideo, file:photo.file, source:photo.record?.url, cache:mediaCache,
    cacheKey:timelineMediaKey(photo, mediaScope) + ':poster',
    openStream:() => openTimelineStream(client, photo),
  });

  return <span ref={tile} className="fp-timeline-thumbnail">
    {isVideo ? <>
      {poster.url && !poster.error && <img src={poster.url} alt="" onError={poster.handlePlaybackError}/>}
      <span className="fp-timeline-thumbnail-play"><Play size={14} fill="currentColor" aria-hidden="true"/></span>
    </> : url && !error
      ? <img src={url} alt="" onError={handlePlaybackError}/>
      : showStatus && error
        ? <span className="fp-timeline-thumbnail-status" aria-hidden="true">プレビューを表示できません</span>
        : <Image size={17} aria-hidden="true"/>}
  </span>;
}

export function FamilyTimelineThumbnails({ client, photos, onOpen, mediaCache, mediaScope, showAll = false }) {
  const summary = timelineMediaSummary(photos.filter(photo => photo.asset_type !== 'video').length,
    photos.filter(photo => photo.asset_type === 'video').length);
  const shown = showAll ? photos : photos.slice(0,2);
  return <div className="fp-timeline-thumbnails" role="group" aria-label={summary}>
    {shown.map((photo,index) => <button key={photo.id} type="button" className="fp-timeline-preview"
      aria-haspopup="dialog" aria-label={`${index+1}件目の${photo.asset_type === 'video' ? '動画' : '写真'}を開く`}
      onClick={event => onOpen(photo.id,event.currentTarget)}>
      <TimelineThumbnail client={client} photo={photo} mediaCache={mediaCache} mediaScope={mediaScope}/>
      {!showAll && index === 1 && photos.length > 2 && <span className="fp-timeline-preview-count" aria-hidden="true">+{photos.length - 2}</span>}
    </button>)}
  </div>;
}

function TimelinePhotoCorrection({ file, onComplete, onClose }) {
  const [dialog, setDialog] = useState(null);
  useEffect(() => {
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [dialog]);
  return <dialog className="fp-timeline-correction-dialog" ref={setDialog} aria-label="年表に添える写真を調整">
    {dialog && <PhotoCorrectionFlow open initialFile={file} answerGutters awaitCompletion portalTarget={dialog}
      title="年表に添える写真を調整" onComplete={onComplete} onClose={onClose}/>}
  </dialog>;
}

function OpenTimelineMedia({ client, photo, index, onOpen, mediaCache, mediaScope, showStatus }) {
  const kind = photo.asset_type === 'video' ? '動画' : '写真';
  return <button type="button" className="fp-timeline-media-button" aria-haspopup="dialog"
    aria-label={photo.caption ? `${photo.caption}の${kind}を開く` : `${index + 1}件目の${kind}を開く`}
    onClick={event => onOpen(photo.id,event.currentTarget)}>
    <TimelineThumbnail client={client} photo={photo} mediaCache={mediaCache} mediaScope={mediaScope} showStatus={showStatus}/>
  </button>;
}

export function FamilyTimelineGallery({ client, photos, onOpen, mediaCache, mediaScope }) {
  return <div className="fp-timeline-photo-grid">{photos.map((photo,index) =>
    <figure key={photo.id}>
      <OpenTimelineMedia client={client} photo={photo} index={index} onOpen={onOpen} mediaCache={mediaCache} mediaScope={mediaScope} showStatus/>
      {photo.caption && <figcaption>{photo.caption}</figcaption>}
    </figure>
  )}</div>;
}

function TimelineViewerMedia({ client, photo, mediaCache, mediaScope }) {
  const isVideo = photo.asset_type === 'video';
  const { url, error, retry, handlePlaybackError } = useTimelineMediaUrl(client, photo, photo.file,
    true, photo.loadRecord, isVideo, mediaCache, mediaScope);
  const canDownload = isVideo && url && !error && !photo.file;
  const description = photo.caption || (isVideo ? '出来事の動画' : '出来事の写真');
  return <>
    <div className="fp-timeline-viewer-media">
      {error ? <p role="alert">ファイルを開けませんでした。 <button type="button" onClick={retry}>もう一度試す</button></p>
        : !url ? <p role="status">{isVideo ? '動画を準備しています…' : '写真を読み込んでいます…'}</p>
        : isVideo ? <video src={url} controls playsInline preload="metadata" aria-label={description}
          onError={handlePlaybackError}/>
        : <img src={url} alt={description} onError={handlePlaybackError}/>}
    </div>
    {(photo.caption || canDownload) && <footer>
      {photo.caption && <p>{photo.caption}</p>}
      {canDownload && <a href={url} download>動画をダウンロード</a>}
    </footer>}
  </>;
}

export function FamilyTimelineViewer({ client, label, photos, initialPhotoId, mediaCache, mediaScope,
  returnFocus, returnLabel = '年表へ戻る', onClose, itemTitle, renderMedia, renderActions }) {
  const dialog = useRef(null);
  const title = useId();
  const [index, setIndex] = useState(() => Math.max(0, photos.findIndex(photo => photo.id === initialPhotoId)));
  const [hasPaged, setHasPaged] = useState(false);
  const shown = Math.min(index, photos.length - 1);
  const current = photos[shown];
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  const close = () => {
    dialog.current.close();
    returnFocus?.focus({preventScroll:true});
    onClose();
  };
  function move(delta) {
    const next = Math.min(Math.max(shown + delta, 0), photos.length - 1);
    if (next === shown) return;
    setHasPaged(true);
    setIndex(next);
  }
  return <dialog className="fp-timeline-viewer" ref={dialog} aria-labelledby={title}
    onCancel={event => { event.preventDefault(); close(); }}
    onKeyDown={event => {
      if (event.target instanceof HTMLVideoElement) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        move(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }}>
    <header>
      <button type="button" onClick={close} autoFocus><ChevronLeft aria-hidden="true"/>{returnLabel}</button>
      <h2 id={title}>{current && itemTitle ? itemTitle(current) : label}</h2>
      {photos.length > 1 && <span className="fp-timeline-viewer-position" aria-live="polite">{shown + 1} / {photos.length}</span>}
      {current && renderActions?.(current, close)}
    </header>
    <div className="fp-timeline-viewer-stage">
      {current && (renderMedia ? <React.Fragment key={current.id}>{renderMedia(current, close, !hasPaged && current.id === initialPhotoId)}</React.Fragment>
        : <TimelineViewerMedia key={current.id} client={client} photo={current} mediaCache={mediaCache} mediaScope={mediaScope}/>)}
      {photos.length > 1 && <>
        <button type="button" className="fp-timeline-viewer-prev" aria-label="前の写真・動画" disabled={shown <= 0} onClick={() => move(-1)}><ChevronLeft aria-hidden="true"/></button>
        <button type="button" className="fp-timeline-viewer-next" aria-label="次の写真・動画" disabled={shown >= photos.length - 1} onClick={() => move(1)}><ChevronRight aria-hidden="true"/></button>
      </>}
    </div>
  </dialog>;
}

export function timelineMediaSummary(photos, videos) {
  return [photos ? `写真 ${photos}枚` : '', videos ? `動画 ${videos}本` : ''].filter(Boolean).join('・');
}

export const defaultAttachmentSharing = {scope:'tree',groupIds:[],individual:true};
export const hasIncompleteAttachmentSharing = queue => queue.some(photo =>
  photo.sharing?.scope === 'group' && !photo.sharing.groupIds.length);

export function TimelineAttachmentPicker({ client, queue, onChange, busy, savedCount = 0,
  savedPhotos = [], recordStore = null, personId, sharingGroups = null }) {
  const [error, setError] = useState('');
  const [recordPickerOpen, setRecordPickerOpen] = useState(false);
  const [pendingPhotos, setPendingPhotos] = useState([]);
  const pendingPhoto = pendingPhotos[0];
  const selectionOrder = useRef(new Map());
  const attachmentCount = savedCount + queue.length;
  const isFull = attachmentCount >= TIMELINE_ATTACHMENT_LIMIT;
  const savesRecords = sharingGroups !== null;
  const select = event => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    try {
      validateTimelinePhotos(files, attachmentCount);
      const selected = files.map(file => ({ id:crypto.randomUUID(), file, caption:'', asset_type:timelineAssetType(file) }));
      selectionOrder.current = new Map([...queue, ...selected].map((item, index) => [item.id, index]));
      const videos = selected.filter(item => item.asset_type === 'video');
      if (videos.length) onChange([...queue, ...videos]);
      setPendingPhotos(selected.filter(item => item.asset_type === 'photo'));
      setError('');
    } catch (cause) { setError(cause.message); }
  };
  return <div className="fp-timeline-attachment-picker">
    <p className="fp-event-photo-privacy">{recordStore?.studio
      ? <><Lock aria-hidden="true"/>引き渡し後、まずご本人が添付を見られます。</>
      : savesRecords
      ? <><RecordScopeIcon scope="tree"/>新しく添付する写真・動画の初期共有範囲は家系図参加者です。</>
      : <><Lock aria-hidden="true"/>新しく添付する写真・動画は登録した人だけが見られます。</>}</p>
    <p className="fp-event-photo-limit">写真・動画 合計 {attachmentCount} / {TIMELINE_ATTACHMENT_LIMIT}件{isFull && '（上限）'}</p>
    <label className="fp-event-photo-picker" aria-disabled={busy || isFull}><Camera aria-hidden="true"/>写真・動画を選ぶ
      <input type="file" accept={timelinePhotoAccept} multiple onChange={select} disabled={busy || isFull}/>
    </label>
    {recordStore && <button className="fp-event-photo-action" type="button" disabled={busy || isFull}
      onClick={() => setRecordPickerOpen(true)}>記録から選ぶ</button>}
    {recordPickerOpen && <React.Suspense fallback={<p className="fp-note" role="status">記録を開いています…</p>}>
      <FamilyRecordPicker store={recordStore} personId={personId}
        excludedIds={new Set([...queue.map(photo => photo.record?.id), ...savedPhotos.map(photo => photo.record_asset_id || photo.record?.id)])}
        max={TIMELINE_ATTACHMENT_LIMIT - attachmentCount} onClose={() => setRecordPickerOpen(false)}
        onAdd={records => {
          onChange([...queue, ...records.map(record => ({
            id:crypto.randomUUID(), record, caption:'', asset_type:record.kind,
          }))]);
          setRecordPickerOpen(false);
        }}/>
    </React.Suspense>}
    {error && <p className="fp-error" role="alert">{error}</p>}
    {pendingPhoto && <TimelinePhotoCorrection key={pendingPhoto.id} file={pendingPhoto.sourceFile || pendingPhoto.file}
      onClose={() => setPendingPhotos(current => current.slice(1))}
      onComplete={file => {
        const replacing = queue.some(item => item.id === pendingPhoto.id);
        validateTimelinePhotos([file], attachmentCount - Number(replacing));
        const adjusted = { ...pendingPhoto, sourceFile:pendingPhoto.sourceFile || pendingPhoto.file, file };
        if (replacing) {
          onChange(queue.map(item => item.id === adjusted.id ? adjusted : item));
          return;
        }
        onChange([...queue, adjusted].sort((a, b) =>
          selectionOrder.current.get(a.id) - selectionOrder.current.get(b.id)));
      }}/>}
    {queue.length > 0 && <section className="fp-event-photo-edit-list" aria-label="保存前の添付">
      {queue.map((photo, index) => <div className="fp-event-photo-edit-row" key={photo.id}>
        <PendingTimelineMedia client={client} photo={photo} file={photo.file} loadRecord={recordStore?.loadMedia}/>
        <div>
          <label>{index + 1}件目のキャプション（任意）
            <input type="text" value={photo.caption} maxLength={240} disabled={busy} onChange={event =>
              onChange(queue.map(item => item.id === photo.id ? { ...item, caption:event.target.value } : item))}/>
          </label>
          {savesRecords && (photo.record
            ? <p className="frs-help">選んだ記録の共有範囲が適用されます。</p>
            : <details className="frs-sharing-details">
              <summary><RecordScopeIcon scope={(photo.sharing || defaultAttachmentSharing).scope}/>
                写真・動画の共有範囲 · {recordScopeLabels[(photo.sharing || defaultAttachmentSharing).scope]}
              </summary>
              <FamilyRecordSharing label={`${index + 1}件目の共有範囲`} value={photo.sharing || defaultAttachmentSharing}
                groups={sharingGroups} saving={busy} onChange={sharing =>
                  onChange(queue.map(item => item.id === photo.id ? {...item,sharing} : item))}/>
            </details>)}
          {photo.asset_type === 'photo' && !photo.record && <button type="button" disabled={busy}
            onClick={() => setPendingPhotos([photo])}>写真を調整する</button>}
          <button type="button" disabled={busy} onClick={() => { setError(''); onChange(queue.filter(item => item.id !== photo.id)); }}>選択を外す</button>
        </div>
      </div>)}
    </section>}
  </div>;
}

export function FamilyEventPhotoManager({ client, event, onSavePhoto, onEditCaption, onRemovePhoto, closeGuard, onOpen, recordStore, personId, allowAdd, sharingGroups }) {
  const [queue, setQueue] = useState([]);
  const [captions, setCaptions] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    closeGuard.current = () => !busy && ((!queue.length && !Object.keys(captions).length) ||
      window.confirm('保存していない添付やキャプションがあります。閉じますか？'));
    return () => { closeGuard.current = null; };
  }, [busy, queue, captions, closeGuard]);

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
    const confirmation = photo.record_asset_id ? '年表からこの添付を外しますか？ 元のファイルは「記録」に残ります。'
      : 'この添付を削除しますか？ 年表と思い出の両方から削除されます。';
    if (!window.confirm(confirmation)) return;
    setBusy(true);
    setError('');
    try { await onRemovePhoto(photo); clearCaption(photo.id); }
    catch { setError('添付を削除できませんでした。もう一度お試しください。'); }
    finally { setBusy(false); }
  };
  return <>
    {allowAdd && <TimelineAttachmentPicker client={client} queue={queue} onChange={setQueue} busy={busy} savedCount={(event.galleryPhotos || event.photos).length}
      savedPhotos={event.galleryPhotos || event.photos} recordStore={recordStore} personId={personId} sharingGroups={sharingGroups}/>}
    {error && <p className="fp-error" role="alert">{error}</p>}
    {queue.length > 0 && <button className="fp-primary" type="button" onClick={save} disabled={busy || hasIncompleteAttachmentSharing(queue)}>{busy ? '保存中…' : `${queue.length}件の添付を保存する`}</button>}
    {event.photos.length > 0 && <section className="fp-event-photo-edit-list" aria-label="保存した添付">
      <h3>保存した添付</h3>
      {event.photos.map((photo, index) => <div className="fp-event-photo-edit-row" key={photo.id}>
        <OpenTimelineMedia client={client} photo={photo} index={index} onOpen={onOpen}/>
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
  </>;
}

export function formatTimelinePhotoUsage(bytes) {
  if (bytes < 1000) return bytes + ' B';
  const megabytes = bytes >= 1_000_000;
  return new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 1 }).format(bytes / (megabytes ? 1_000_000 : 1000))
    + (megabytes ? ' MB' : ' KB');
}
