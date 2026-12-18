// Pictures for the photoreal try-on: the best frame from each of eight directions of the scan's last, relaxed turn.
// They stay on this device. They are only sent to the try-on service after the shopper agrees, picture by picture.
export const SECTORS = 8; // 0 = facing the camera, then every 45 degrees round
export type ShotSet = { at: number; shots: (string | null)[] }; // JPEG data URLs, by direction

let current: ShotSet | null = null;
export const setShots = (s: ShotSet | null) => { current = s; };
export const getShots = () => current;

const DB = 'dv_tryon', STORE = 'kv', KEEP = 30 * 864e5;
function db(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    if (typeof indexedDB === 'undefined') return no(new Error('no storage'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
}
async function op<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const d = await db();
  return new Promise((ok, no) => { const t = d.transaction(STORE, mode), q = run(t.objectStore(STORE)); q.onsuccess = () => ok(q.result as T); q.onerror = () => no(q.error); });
}
export const put = (key: string, value: unknown) => op<void>('readwrite', (s) => s.put(value, key)).catch(() => undefined);
export const get = <T,>(key: string) => op<T | undefined>('readonly', (s) => s.get(key)).catch(() => undefined);
export const clearAll = () => op<void>('readwrite', (s) => s.clear()).catch(() => undefined);

/** The scan's pictures: this visit's if there are any, otherwise the ones kept on this device (for 30 days). */
export async function loadShots(): Promise<ShotSet | null> {
  if (current) return current;
  const s = await get<ShotSet>('shots');
  return s && Date.now() - s.at < KEEP ? (current = s) : null;
}
