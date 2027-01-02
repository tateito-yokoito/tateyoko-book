import { readBookPhotoBytes } from './bookPhotoDeviceDraft.js';

const databaseName = 'tateyoko-guest-trial-drafts';
const storeName = 'answers';

async function withStore(mode, action) {
  const database = await new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error('端末の一時保存を利用できません。'));
      return;
    }
    const open = indexedDB.open(databaseName, 1);
    open.onupgradeneeded = () => {
      const store = open.result.createObjectStore(storeName, { keyPath: ['scope', 'questionId'] });
      store.createIndex('scope', 'scope');
      store.createIndex('expiresAt', 'expiresAt');
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      let value;
      transaction.oncomplete = () => resolve(value);
      transaction.onabort = () => reject(transaction.error || new Error('端末の一時保存を完了できませんでした。'));
      action(transaction.objectStore(storeName), result => { value = result; });
    });
  } finally {
    database.close();
  }
}

async function scopeFor(session) {
  const bytes = new TextEncoder().encode(session.token);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function saveGuestTrialDeviceDraft(session, draft) {
  const { blob, ...fields } = draft;
  // Store bytes rather than File handles, including the canvas JPEG already
  // materialized by the photo editor before the network request.
  const bytes = blob && await (draft.kind === 'photo' ? readBookPhotoBytes(blob) : blob.arrayBuffer());
  const record = {
    ...fields, bytes, mime: blob?.type, fileName: blob?.name,
    scope: await scopeFor(session), expiresAt: Date.parse(session.expiresAt), updatedAt: Date.now(),
  };
  await withStore('readwrite', store => store.put(record));
}

export async function listGuestTrialDeviceDrafts(session) {
  const scope = await scopeFor(session);
  const records = await withStore('readwrite', (store, result) => {
    const expired = store.index('expiresAt').openCursor(IDBKeyRange.upperBound(Date.now()));
    expired.onsuccess = () => {
      const cursor = expired.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };
    const current = store.index('scope').getAll(scope);
    current.onsuccess = () => result(current.result);
  });
  return records.filter(record => record.expiresAt > Date.now())
    .sort((first, second) => second.updatedAt - first.updatedAt)
    .map(({ bytes, mime, fileName, ...draft }) => ({
      ...draft,
      blob: bytes ? new File([bytes], fileName || 'recording', { type: mime }) : undefined,
    }));
}

export async function clearGuestTrialDeviceDraft(session, draft) {
  const scope = await scopeFor(session);
  await withStore('readwrite', store => {
    if (!draft) {
      const matching = store.index('scope').openKeyCursor(IDBKeyRange.only(scope));
      matching.onsuccess = () => {
        const cursor = matching.result;
        if (cursor) {
          store.delete(cursor.primaryKey);
          cursor.continue();
        }
      };
      return;
    }
    const key = [scope, draft.questionId];
    const current = store.get(key);
    current.onsuccess = () => {
      if (current.result?.id === draft.id) store.delete(key);
    };
  });
}
