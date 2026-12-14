// Online-only PWA. Never cache authentication, API responses or personal media.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const stream = url.pathname.match(/^\/_family-video\/([0-9a-f-]{36})$/);
  event.respondWith(stream ? readFamilyVideo(event, stream[1]) : fetch(event.request));
});


async function readFamilyVideo(event, key) {
  const page = event.clientId && await self.clients.get(event.clientId);
  if (!page) return new Response(null, {status:404});
  const stream = await new Promise(resolve => {
    const channel = new MessageChannel();
    const finish = value => {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(value);
    };
    const timeout = setTimeout(() => finish(null), 2500);
    channel.port1.onmessage = message => finish(message.data);
    try { page.postMessage({familyVideoKey:key}, [channel.port2]); }
    catch { finish(null); }
  });
  if (!stream?.token || !/^https:\/\/(wquxjeqkumossjxehdop|zpswxefgfabzvxdbtyvq)\.supabase\.co\/functions\/v1\/read-family-story-attachment$/.test(stream.endpoint))
    return new Response(null, {status:404});
  const headers = {Authorization:'Bearer '+stream.token, 'Content-Type':'application/json'};
  const range = event.request.headers.get('Range');
  if (range) headers.Range = range;
  try {
    const reply = await fetch(stream.endpoint, {method:'POST', credentials:'omit', headers,
      body:JSON.stringify(stream.body), redirect:'error', cache:'no-store', signal:event.request.signal});
    const mime = reply.headers.get('X-Media-Type');
    if (!reply.ok || !/^video\/(mp4|quicktime|webm)$/i.test(mime||'')) {
      await reply.body?.cancel();
      return new Response(null, {status:reply.ok ? 415 : reply.status});
    }
    const responseHeaders = new Headers({'Content-Type':mime, 'Cache-Control':'private, no-store',
      'X-Content-Type-Options':'nosniff'});
    for (const name of ['Content-Range', 'Content-Length', 'Accept-Ranges']) {
      const value = reply.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(reply.body, {status:reply.status, headers:responseHeaders});
  } catch {
    return new Response(null, {status:503});
  }
}
