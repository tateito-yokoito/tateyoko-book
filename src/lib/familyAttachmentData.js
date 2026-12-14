const inFlightByClient = new WeakMap();

export async function readFamilyAttachment(client, kind, id, personId) {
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
  const load = client.functions.invoke('read-family-story-attachment', {
    headers:{ Authorization:'Bearer ' + session.access_token },
    body:{ kind, id, ...(personId ? { personId } : {}) },
  }).then(({ data, error, response }) => {
    if (error) throw error;
    const mime = response?.headers.get('X-Media-Type');
    return mime ? data.slice(0, data.size, mime) : data;
  }).finally(() => requests.delete(key));
  requests.set(key, load);
  return load;
}
