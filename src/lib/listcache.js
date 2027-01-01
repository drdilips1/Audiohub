// Lists kept on the phone (owner, 1 Jan: "the list loads too slow"): Home's Audible lists were
// downloaded again on every launch. Now the last copy shows at once; when it is older than
// `maxAge` a fresh one is fetched quietly after the app's first seconds, for next time.
import { afterStart } from './foreground.js';

const DB = 'inkwell-lists';
let dbp = null;
const db = () =>
  (dbp ||= new Promise((resolve) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('l');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  }));
const tx = async (mode, fn) => {
  const d = await db();
  if (!d) return undefined;
  return new Promise((resolve) => {
    try {
      const q = fn(d.transaction('l', mode).objectStore('l'));
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
};
const read = (key) => tx('readonly', (s) => s.get(key));
const write = (key, v) => tx('readwrite', (s) => s.put({ at: Date.now(), v }, key));

const refreshing = new Set();
/** `fetcher()`'s list under `key`: the saved copy at once if there is one (refreshed in the background when stale). */
export async function cachedList(key, fetcher, maxAge = 6 * 3600e3) {
  const saved = await read(key).catch(() => undefined);
  const fresh = () =>
    fetcher().then((v) => {
      if (Array.isArray(v) && v.length) write(key, v);
      return v;
    });
  if (saved?.v?.length) {
    if (Date.now() - saved.at > maxAge && !refreshing.has(key)) {
      refreshing.add(key);
      afterStart(8000)
        .then(fresh)
        .catch(() => {})
        .finally(() => refreshing.delete(key));
    }
    return saved.v;
  }
  return fresh();
}
