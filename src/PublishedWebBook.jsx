import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import WebBook from './WebBook.jsx';
import { applySampleWebBookCover, SAMPLE_WEB_BOOK_ID } from './WebBookCover.jsx';
import { groupSampleWebBook } from './lib/sampleWebBookThemes.js';
import { webBookShelfParams, webBookShelfReturnHref } from './lib/webBookEntry.js';

const accessKey = publicId => `tateyoko.voice.${publicId}.access.v1`;

function readAccess(publicId) {
  try { return JSON.parse(localStorage.getItem(accessKey(publicId)) || '{}'); }
  catch { return {}; }
}

// The printed QR identifies a publication. Its reader deliberately shares the
// exact presentation component used by the administrator's draft preview.
export default function PublishedWebBook({ supabaseClient, publicId, demo = false }) {
  const [shelfHref] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('from_shelf')) return webBookShelfReturnHref(params);
    const saved = window.history.state?.webBookShelf;
    return saved?.publicId === publicId ? webBookShelfReturnHref(new URLSearchParams(saved.params)) : null;
  });
  useLayoutEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('from_shelf')) return;
    const shelfParams = new URLSearchParams();
    for (const key of webBookShelfParams) {
      if (url.searchParams.has(key)) shelfParams.set(key, url.searchParams.get(key));
      url.searchParams.delete(key);
    }
    // Keep the return path with this visit. The URL can be copied as a standalone reader link.
    window.history.replaceState({
      ...window.history.state,
      webBookShelf: shelfHref ? { publicId, params:shelfParams.toString() } : null,
    }, '', url);
  }, [publicId, shelfHref]);
  const [state, setState] = useState({ status: 'loading', publication: null, invalidCode: false });
  const [code, setCode] = useState('');
  const assetCache = useRef(new Map());
  const privateAssetUrls = useRef(new Map());
  const assetRequests = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    const urls = privateAssetUrls.current;
    assetRequests.current = controller;
    return () => {
      controller.abort();
      urls.forEach(url => URL.revokeObjectURL(url));
      urls.clear();
      assetCache.current.clear();
    };
  }, [publicId, supabaseClient]);

  const load = useCallback(async (accessCode = '') => {
    setState(previous => ({ ...previous, status: 'loading' }));
    const { data, error } = await supabaseClient.functions.invoke('public-voice', {
      body: { publicId, accessCode, accessToken: readAccess(publicId).token || '' }
    });
    if (!error && data?.codeRequired) {
      setState({ status: 'locked', publication: null, invalidCode: Boolean(data.invalidCode) });
      return;
    }
    if (error || !data?.success || !data.publication) {
      setState({ status: 'unavailable', publication: null, invalidCode: false });
      return;
    }
    if (data.accessToken) {
      localStorage.setItem(accessKey(publicId), JSON.stringify({ token: data.accessToken }));
    }
    assetCache.current.clear();
    setState({ status: 'ready', publication: data.publication, invalidCode: false });
  }, [publicId, supabaseClient]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex,nofollow,noarchive';
    document.head.appendChild(robots);
    return () => robots.remove();
  }, []);

  const resolveAsset = useCallback(async ({ kind, itemOrder, assetIndex, videoIndex }) => {
    const key = kind.startsWith('video') ? `${kind}:${videoIndex}` : `${kind}:${itemOrder}:${assetIndex}`;
    const cached = assetCache.current.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.url;
    const signal = assetRequests.current?.signal;
    const { data, error, response } = await supabaseClient.functions.invoke('public-voice', {
      signal,
      body: { action: 'asset', publicId, kind, itemOrder, assetIndex, videoIndex,
        accessToken: readAccess(publicId).token || '' }
    });
    if (error || signal?.aborted) throw Error('素材を取得できませんでした。');
    if (data instanceof Blob) {
      const mime = response?.headers.get('X-Media-Type') || '';
      const safeMime = /^(?:audio\/[\w.+-]+|video\/(?:mp4|webm)|image\/(?:jpeg|png|gif|webp|avif|heic|heif|bmp|tiff))(?:\s*;.*)?$/i.test(mime) ? mime : '';
      const url = URL.createObjectURL(data.slice(0, data.size, safeMime));
      const previous = privateAssetUrls.current.get(key);
      if (previous) URL.revokeObjectURL(previous);
      privateAssetUrls.current.set(key, url);
      return url;
    }
    if (!data?.success || !data.asset?.url) throw Error('素材を取得できませんでした。');
    const lifetime = Math.max(30, Number(data.asset.expiresInSeconds || 0) - 60);
    assetCache.current.set(key, { url: data.asset.url, expiresAt: Date.now() + lifetime * 1000 });
    return data.asset.url;
  }, [publicId, supabaseClient]);

  if (state.status === 'ready') {
    const publication = demo && publicId === SAMPLE_WEB_BOOK_ID ? groupSampleWebBook(state.publication) : state.publication;
    return <WebBook publication={applySampleWebBookCover(publicId,publication)}
      resolveAsset={resolveAsset} shelfHref={shelfHref} />;
  }
  return <main className="wb wb-message">
    {state.status === 'loading' && <p role="status">Webブックを読み込んでいます…</p>}
    {state.status === 'locked' && <form onSubmit={event => { event.preventDefault(); load(code); }}>
      <h1>合言葉を入力してください</h1>
      <input value={code} onChange={event => setCode(event.target.value)} inputMode="numeric" autoComplete="off" aria-label="合言葉" />
      {state.invalidCode && <p role="alert">合言葉を確認してください。</p>}
      <button type="submit">Webブックを開く</button>
    </form>}
    {state.status === 'unavailable' && <><h1>Webブックを開けませんでした</h1>
      <p>時間をおいて、もう一度お試しください。</p><button type="button" onClick={() => load()}>再読み込み</button></>}
  </main>;
}
