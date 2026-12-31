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

export const bookPhotoDeviceDraft = {
  load(key) {
    return withStore('readonly', (store, result) => {
      const read = store.get(key);
      read.onsuccess = () => result(read.result ?? null);
    });
  },

  create(key, draft) {
    return withStore('readwrite', (store, result) => {
      const read = store.get(key);
      read.onsuccess = () => {
        if (!read.result) store.add(draft, key);
        result(read.result ?? draft);
      };
    });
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
