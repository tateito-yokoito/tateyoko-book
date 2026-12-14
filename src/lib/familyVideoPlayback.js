const pendingStreams = new Map();

function handlePlaybackRequest(event) {
  const key = event.data?.familyVideoKey;
  const port = event.ports[0];
  const stream = pendingStreams.get(key);
  if (!port || !stream) return;
  Promise.all([stream.account, stream.client.auth.getSession()]).then(([account, { data, error }]) => {
    if (error || !account || data?.session?.user?.id!==account || !data.session.access_token
      || !pendingStreams.has(key)) return port.postMessage(null);
    port.postMessage({
      endpoint: new URL('/functions/v1/read-family-story-attachment', stream.client.supabaseUrl).href,
      token: data.session.access_token,
      body: stream.body,
    });
  }).catch(() => port.postMessage(null));
}

export function openFamilyVideo(client, body) {
  const worker = globalThis.navigator?.serviceWorker;
  if (!worker?.controller || !globalThis.crypto?.randomUUID || !client?.supabaseUrl) return null;
  const key = crypto.randomUUID();
  if (!pendingStreams.size) worker.addEventListener('message', handlePlaybackRequest);
  const account = client.auth.getSession().then(({ data }) => data?.session?.user?.id).catch(() => null);
  pendingStreams.set(key, { client, body, account });
  return {
    url: '/_family-video/' + key,
    release() {
      pendingStreams.delete(key);
      if (!pendingStreams.size) worker.removeEventListener('message', handlePlaybackRequest);
    },
  };
}
