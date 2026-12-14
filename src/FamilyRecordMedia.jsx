import React, { useRef } from 'react';
import { Image, Play } from 'lucide-react';
import { useFamilyMedia, useVisibleFamilyMedia } from './lib/useFamilyMedia.js';

export default function FamilyRecordMedia({ record, full = false, loadMedia, openVideo, onViewed }) {
  const container = useRef(null);
  const file = record.adjustedFile || record.file;
  const video = record.kind === 'video';
  const visible = useVisibleFamilyMedia(container, full);
  const remoteVideoTile = video && !full && !file && !record.url;
  const { url, error, retry, handlePlaybackError } = useFamilyMedia({
    id:record.id, revision:record.adjustmentId, file, source:record.url,
    enabled:visible && !remoteVideoTile, loaderScope:loadMedia,
    load:loadMedia ? () => loadMedia(record) : null,
    openStream:video && full && openVideo ? () => openVideo(record) : null,
  });
  const label = record.title || (video ? '記録の動画' : '記録の写真');
  return <span ref={container} className="frs-media-content">
    {error ? full ? <span role="status">ファイルを開けませんでした。 <button type="button" onClick={retry}>もう一度試す</button></span>
      : <Image size={20} aria-hidden="true"/> :
      url ? (video ? <video src={full ? url : url + '#t=0.001'} controls={full} muted={!full} playsInline
        onPlaying={onViewed ? () => onViewed(record) : undefined} onError={handlePlaybackError}
        preload="metadata" aria-label={full ? label : undefined} aria-hidden={!full}/>
      : <img src={url} alt={full ? label : ''} onError={handlePlaybackError} onLoad={onViewed ? () => onViewed(record) : undefined}/>)
      : full ? <span role="status">{video ? '動画を準備しています…' : '写真を読み込んでいます…'}</span>
      : !video && <Image size={20} aria-hidden="true"/>}
    {video && !full && <span className="frs-play"><Play size={18} fill="currentColor" aria-hidden="true"/></span>}
  </span>;
}
