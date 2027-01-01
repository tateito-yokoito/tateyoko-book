const databaseName = 'tateyoko-book-photo-drafts';
const storeName = 'pending-uploads';

async function withStore(mode, action) {
  const database = await new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('この端末では写真を一時保存できません。'));
      return;
    }
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      let result;
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
      action(transaction.objectStore(storeName), value => { result = value; });
    });
  } finally {
    database.close();
  }
}

export class BookPhotoDeviceSaveError extends Error {
  constructor(cause) {
    super('切り抜いた写真をこの端末に保存できませんでした。画面を開いたまま再試行するか、写真を保存してください。', { cause });
  }
}

function restoreFile(draft) {
  if (!draft?.bytes) return draft;
  const { bytes, ...metadata } = draft;
  return { ...metadata, file: new Blob([bytes], { type: 'image/jpeg' }) };
}

export const bookPhotoDeviceDraft = {
  async load(key) {
    const draft = await withStore('readonly', (store, result) => {
      const read = store.get(key);
      read.onsuccess = () => result(read.result ?? null);
    });
    return restoreFile(draft);
  },

  async create(key, draft) {
    try {
      // Persist the JPEG bytes without depending on File/Blob cloning in Safari.
      const { file, ...metadata } = draft;
      const bytes = await file.arrayBuffer();
      if (!bytes.byteLength) throw new Error('Empty cropped photo');
      const saved = await withStore('readwrite', (store, result) => {
        const read = store.get(key);
        read.onsuccess = () => {
          try {
            if (!read.result) store.add({ ...metadata, bytes }, key);
            result(read.result);
          } catch {
            store.transaction.abort();
          }
        };
      });
      return saved ? restoreFile(saved) : draft;
    } catch (cause) {
      throw new BookPhotoDeviceSaveError(cause);
    }
  },

  markRegistered(key, id) {
    return withStore('readwrite', (store, result) => {
      const read = store.get(key);
      read.onsuccess = () => {
        const draft = read.result;
        if (draft?.id !== id) return;
        store.put({ ...draft, registered: true }, key);
        result(true);
      };
    });
  },

  clear(key, id) {
    return withStore('readwrite', store => {
      const read = store.get(key);
      read.onsuccess = () => {
        if (read.result?.id === id) store.delete(key);
      };
    });
  },
};
