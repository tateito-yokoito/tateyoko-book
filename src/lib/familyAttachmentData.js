const inFlightByClient = new WeakMap();

function read(client, body, token) {
  return client.functions.invoke('read-family-story-attachment', {
    ...(token ? { headers:{ Authorization:'Bearer ' + token } } : {}),
    body,
  }).then(({ data, error, response }) => {
    if (error) throw error;
    const mime = response?.headers.get('X-Media-Type');
    // The operator client fetches media in the parent window. The preview and
    // its cache expect a Blob created in the person page's own window.
    if (client.operator) return new Blob([data], { type:mime || data.type });
    return mime ? data.slice(0, data.size, mime) : data;
  });
}

export async function readFamilyAttachment(client, kind, id, personId) {
  const body = { kind, id, ...(personId ? { personId } : {}) };
  if (client.operator || !client.auth?.getSession) return read(client, body);
  const { data:sessionData, error:sessionError } = await client.auth.getSession();
  const session = sessionData?.session;
  if (sessionError || !session?.access_token) throw sessionError || new Error('ログインを確認してください');
  let requests = inFlightByClient.get(client);
  if (!requests) {
    requests = new Map();
    inFlightByClient.set(client, requests);
  }
  const key = JSON.stringify([session.user.id, kind, id, personId]);
  if (requests.has(key)) return requests.get(key);
  const load = read(client, body, session.access_token).finally(() => requests.delete(key));
  requests.set(key, load);
  return load;
}
