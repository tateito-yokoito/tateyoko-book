const scopesByClient = new WeakMap();
const retention = 60_000;
const maxMediaBytes = 24 * 1024 * 1024;
const maxEntries = 100;

// Keep recently viewed data in memory only, and only within its account and tree.
export function familyMediaCache(client, accountId, familyId) {
  const scope = JSON.stringify([accountId, familyId]);
  let cache = scopesByClient.get(client);
  if (cache?.scope === scope) return cache;
  if (cache) cache.clear();
  const values = new Map();
  const pending = new Map();
  let bytes = 0;

  function remove(key) {
    bytes -= values.get(key)?.size || 0;
    values.delete(key);
  }

  cache = {
    scope,
    clear() {
      pending.clear();
      values.clear();
      bytes = 0;
    },
    get(key) {
      const entry = values.get(key);
      if (!entry) return undefined;
      if (entry.expires <= Date.now()) {
        remove(key);
        return undefined;
      }
      values.delete(key);
      values.set(key, entry);
      return entry.value;
    },
    set(key, value) {
      const size = value instanceof Blob ? value.size : 0;
      if (size > maxMediaBytes) return;
      remove(key);
      values.set(key, { value, size, expires:Date.now() + retention });
      bytes += size;
      while (bytes > maxMediaBytes || values.size > maxEntries) remove(values.keys().next().value);
    },
    load(key, fetchValue) {
      const cached = cache.get(key);
      if (cached !== undefined) return Promise.resolve(cached);
      if (pending.has(key)) return pending.get(key);
      const result = Promise.resolve().then(fetchValue).then(value => {
        if (pending.get(key) === result && value != null) cache.set(key, value);
        return value;
      }).finally(() => { if (pending.get(key) === result) pending.delete(key); });
      pending.set(key, result);
      return result;
    },
  };
  scopesByClient.set(client, cache);
  return cache;
}
