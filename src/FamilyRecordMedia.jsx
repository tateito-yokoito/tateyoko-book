import React, { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';

export default function FamilyRecordMedia({ record, full = false, loadMedia, onViewed }) {
  const container = useRef(null);
  const [objectUrl, setObjectUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const file = record.adjustedFile || record.file;
  useEffect(() => {
    let active = true;
    let url;
    let observer;
    const show = blob => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      setObjectUrl(url);
    };
    setObjectUrl('');
    setFailed(false);
    if (file) show(file);
    else if (loadMedia && !record.url) {
      const load = () => loadMedia(record).then(show).catch(() => { if (active) setFailed(true); });
      if (full || !window.IntersectionObserver) load();
      else {
        observer = new IntersectionObserver(([entry]) => {
          if (!entry.isIntersecting) return;
          observer.disconnect();
          load();
        }, { rootMargin:'120px' });
        observer.observe(container.current.parentElement);
      }
    }
    return () => {
      active = false;
      observer?.disconnect();
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, record, loadMedia, full]);
  const url = objectUrl || record.url;
  return <span ref={container} style={{ display:'contents' }}>
    {failed && <span>読み込めませんでした</span>}
    {url && (record.kind === 'video' ? <>
      <video src={full ? url : url + '#t=0.001'} controls={full} muted={!full} playsInline
        onPlaying={onViewed ? () => onViewed(record) : undefined}
        preload={full ? 'metadata' : 'auto'} aria-label={full ? record.title || '記録の動画' : undefined} aria-hidden={!full}/>
      {!full && <span className="frs-play"><Play size={15} fill="currentColor" aria-hidden="true"/></span>}
    </> : <img src={url} alt={full ? record.title || '記録の写真' : ''} loading="lazy" onLoad={onViewed ? () => onViewed(record) : undefined}/>)}
  </span>;
}
