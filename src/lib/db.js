// Minimal IndexedDB key-value store. Far more room than localStorage and doesn't block the page.
let dbp;
const open = () =>
  (dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open('attrack', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));

const tx = async (mode, fn) => {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction('kv', mode);
    const req = fn(t.objectStore('kv'));
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
  });
};

export const get = (k) => tx('readonly', (s) => s.get(k));
export const set = (k, v) => tx('readwrite', (s) => s.put(v, k));
export const del = (k) => tx('readwrite', (s) => s.delete(k));
export const clear = () => tx('readwrite', (s) => s.clear());
export const keys = () => tx('readonly', (s) => s.getAllKeys());
export async function delPrefix(prefix) {
  const all = await keys();
  await Promise.all(all.filter((k) => String(k).startsWith(prefix)).map(del));
}
