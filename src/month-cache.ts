import { shiftMonth, utcMonthStart } from "./range";
import type { CachedMonth } from "./types";

export type Entry = {
  key: string;
  owner: string;
  revision: string;
  fetchedAt: number;
  value: CachedMonth;
};
const hour = 3600000;
export const MAX_CACHE_AGE = 48 * hour;
export function usable(row: Entry, now = Date.now()) {
  const current = utcMonthStart(new Date(row.fetchedAt));
  const month = row.value?.month;
  const ttl = month === current ? hour / 4 : month === shiftMonth(current, -1) ? hour : MAX_CACHE_AGE;
  return !!month && month <= utcMonthStart(new Date(now)) && row.key === row.owner + "." + month && row.fetchedAt <= now &&
    now - row.fetchedAt < ttl && row.value.amounts &&
    Object.values(row.value.amounts).every(v => Number.isSafeInteger(v?.activity) && Number.isSafeInteger(v?.budgeted));
}

let opening: Promise<IDBDatabase> | undefined;
function database() {
  return opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("tools-for-ynab.months", 2);
    request.onupgradeneeded = event => {
      if (event.oldVersion < 1) request.result.createObjectStore("months", { keyPath: "key" });
      request.result.createObjectStore("cache", { keyPath: "key" });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = undefined; };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Monthly cache blocked"));
  });
}

export async function transaction(name: "months" | "cache", run: (store: IDBObjectStore) => void, signal?: AbortSignal) {
  const db = await database();
  signal?.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(name, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    run(tx.objectStore(name));
  });
}

export async function clearHistory() {
  try {
    await Promise.all([
      transaction("months", store => store.clear()),
      transaction("cache", store => store.clear()),
    ]);
    return true;
  } catch {
    return false;
  }
}

// Never serve a previous revision on the strength of matching spending totals.
// An assignment edit or category move can leave the total unchanged.
export class MonthCache {
  private memory = new Map<string, Entry>();
  persistent = true;

  async verify(owners: Map<string, string>, signal: AbortSignal) {
    const keep = (entry: Entry) => owners.get(entry.owner) === entry.revision && usable(entry);
    for (const [key, entry] of this.memory) if (!keep(entry)) this.memory.delete(key);
    try {
      await transaction("months", store => {
        const scan = store.openCursor();
        scan.onsuccess = () => {
          const cursor = scan.result;
          if (!cursor || signal.aborted) return;
          const row = cursor.value as Entry;
          if (!keep(row)) cursor.delete();
          else if ((this.memory.get(row.key)?.fetchedAt ?? 0) < row.fetchedAt) this.memory.set(row.key, row);
          cursor.continue();
        };
      }, signal);
    } catch {
      signal.throwIfAborted();
      this.persistent = false;
    }
  }

  read(owner: string, revision: string, month: string) {
    const row = this.memory.get(owner + "." + month);
    return row && row.revision === revision && usable(row) ? row.value : null;
  }

  async write(owner: string, revision: string, value: CachedMonth, signal: AbortSignal) {
    signal.throwIfAborted();
    const key = owner + "." + value.month;
    const entry = { key, owner, revision, value, fetchedAt: Date.now() };
    this.memory.set(key, entry);
    if (!revision) return;
    try {
      await transaction("months", store => store.put(entry), signal);
    } catch {
      signal.throwIfAborted();
      this.persistent = false;
    }
  }
}
