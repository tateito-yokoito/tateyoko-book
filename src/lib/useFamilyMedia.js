import { familyVideoPoster } from './familyVideoPoster.js';
import { useEffect, useRef, useState } from 'react';

function canRetry(error) {
  const status = error?.context?.status ?? error?.status;
  return error?.name === 'FunctionsFetchError' || error instanceof TypeError
    || status === 408 || status === 429 || (status >= 500 && status < 600);
}

export function useFamilyMedia({ id, revision, file, source, load, openStream, enabled, loaderScope, cache, cacheKey }) {
  const [media, setMedia] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [preferFile, setPreferFile] = useState(false);
  const actions = useRef(null);
  actions.current = { load, openStream };
  useEffect(() => {
    if (!enabled || source) return;
    const identity = { id, revision, file, loaderScope, cacheKey };
    let active = true;
    let release;
    let timer;
    let retried = false;
    const show = (url, streaming = false) => {
      if (active) setMedia({ ...identity, url, streaming });
    };
    const showFile = blob => {
      if (!active) return;
      if (!(blob instanceof Blob) || !blob.size) throw new Error('メディアを開けません');
      const url = URL.createObjectURL(blob);
      release = () => URL.revokeObjectURL(url);
      show(url);
    };
    async function start() {
      try {
        if (file) return showFile(file);
        const stream = !preferFile && await actions.current.openStream?.();
        if (!active) { stream?.release?.(); return; }
        if (stream) {
          release = stream.release;
          show(stream.url, true);
        } else if (actions.current.load) {
          const fetchFile = actions.current.load;
          if (cache && cacheKey && !attempt) {
            const cached = cache.get(cacheKey);
            if (cached) return showFile(cached);
            return await cache.load(cacheKey, fetchFile).then(showFile);
          }
          await Promise.resolve(fetchFile()).then(showFile);
        }
      } catch (error) {
        if (!active) return;
        if (!retried && canRetry(error)) {
          retried = true;
          timer = setTimeout(start, 300);
        } else setMedia({ ...identity, error:true });
      }
    }
    void start();
    return () => {
      active = false;
      clearTimeout(timer);
      release?.();
    };
  }, [id, revision, file, enabled, source, attempt, preferFile, loaderScope, cache, cacheKey]);
  const current = media && media.id === id && media.revision === revision && media.file === file
    && media.loaderScope === loaderScope && media.cacheKey === cacheKey ? media : null;
  function handlePlaybackError() {
    if (current?.streaming) {
      setMedia(null);
      setPreferFile(true);
    } else if (!current?.error) setMedia({ id, revision, file, loaderScope, cacheKey, error:true });
  }
  return {
    url: source || current?.url || '',
    error: Boolean(current?.error),
    retry: () => { setMedia(null); setPreferFile(false); setAttempt(count => count + 1); },
    handlePlaybackError,
  };
}

export function useVisibleFamilyMedia(target, eager = false) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (eager || visible) return;
    if (!globalThis.IntersectionObserver) { setVisible(true); return; }
    if (!target.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setVisible(true);
      observer.disconnect();
    }, { rootMargin:'120px' });
    observer.observe(target.current);
    return () => observer.disconnect();
  }, [eager, target, visible]);
  return eager || visible;
}

export function useFamilyVideoPoster({ enabled, file, source, openStream, cache, cacheKey }) {
  const request = useRef(null);
  request.current = openStream;
  return useFamilyMedia({
    enabled, id:cacheKey, revision:file || source, loaderScope:cache,
    cache:!file && !source ? cache : undefined, cacheKey,
    load:openStream || file || source
      ? () => familyVideoPoster(request.current, file, source)
      : null,
  });
}
