import React, { useEffect, useRef } from 'react';
import { Image, Play } from 'lucide-react';
import { useFamilyMedia, useFamilyVideoPoster, useVisibleFamilyMedia } from './lib/useFamilyMedia.js';

export default function FamilyRecordMedia({ record, full = false, loadMedia, openVideo, mediaCache, mediaScope, onViewed, showPlayBadge = true, showPoster = false, autoPlay = false }) {
  const container = useRef(null);
  const player = useRef(null);
  const file = record.adjustedFile || record.file;
  const video = record.kind === 'video';
  const visible = useVisibleFamilyMedia(container, full);
  const preview = video && !full;
  const key = JSON.stringify(['record',mediaScope,record.id,record.adjustmentId]);
  const poster = useFamilyVideoPoster({
    enabled:visible && video && (preview || showPoster), file, source:record.url, cache:mediaCache, cacheKey:key + ':poster',
    openStream:openVideo ? () => openVideo(record) : null,
  });
  const { url, error, retry, handlePlaybackError } = useFamilyMedia({
    id:record.id, revision:record.adjustmentId, file, source:record.url,
    enabled:visible && !preview, loaderScope:loadMedia,
    cache:video ? undefined : mediaCache, cacheKey:key,
    load:loadMedia ? () => loadMedia(record) : null,
    openStream:video && full && openVideo ? () => openVideo(record) : null,
  });
  useEffect(() => {
    if (autoPlay && url && !error && player.current) {
      void player.current.play().catch(() => {});
    }
  }, [autoPlay, url, error]);
  const label = record.title || (video ? '記録の動画' : '記録の写真');
  return <span ref={container} className="frs-media-content">
    {preview ? poster.url && !poster.error && <img src={poster.url} alt="" onError={poster.handlePlaybackError}/> : error ? full ? <span role="status">ファイルを開けませんでした。 <button type="button" onClick={retry}>もう一度試す</button></span>
      : <Image size={20} aria-hidden="true"/> :
      url ? (video ? <video ref={player} src={url} controls playsInline autoPlay={autoPlay} poster={showPoster && !poster.error ? poster.url || undefined : undefined}
        onPlaying={onViewed ? () => onViewed(record) : undefined} onError={handlePlaybackError}
        preload="metadata" aria-label={full ? label : undefined} aria-hidden={!full}/>
      : <img src={url} alt={full ? label : ''} onError={handlePlaybackError} onLoad={onViewed ? () => onViewed(record) : undefined}/>)
      : full ? <span role="status">{video ? '動画を準備しています…' : '写真を読み込んでいます…'}</span>
      : !video && <Image size={20} aria-hidden="true"/>}
    {video && !full && showPlayBadge && <span className="frs-play"><Play size={18} fill="currentColor" aria-hidden="true"/></span>}
  </span>;
}
