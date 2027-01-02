import { signedOutSince } from "./browser-storage";
import { MAX_CACHE_AGE, transaction } from "./month-cache";
import type { Token } from "./oauth";

type RecordEntry = { key: string; savedAt: number; value: unknown };

function usable(entry: RecordEntry, now = Date.now()) {
  return Number.isFinite(entry.savedAt) && entry.savedAt <= now &&
    now - entry.savedAt < MAX_CACHE_AGE && Object.hasOwn(entry, "value");
}

export type Settings = {
  read<T>(name: string): T | null;
  write(name: string, value: unknown, persist?: boolean): void;
};

// Load the small records once so dashboards can restore their initial state
// synchronously. Spending details load separately after verifying plan access.
export class BrowserCache {
  available = true;
  private entries = new Map<string, RecordEntry>();
  readonly authorization: Settings;

  constructor(private key: string, private expiresAt: number, private onError = () => {}, private issuedAt = Date.now()) {
    this.authorization = this.scope("connection." + key);
  }

  get expired() { return Date.now() >= this.expiresAt || signedOutSince(this.issuedAt); }
  get accountId() { return this.authorization.read<{ account: string }>("catalog")?.account; }

  private unavailable = () => {
    this.available = false;
    this.onError();
  };

  async load() {
    try {
      await transaction("cache", store => {
        const scan = store.openCursor();
        scan.onsuccess = () => {
          const cursor = scan.result;
          if (!cursor) return;
          const entry = cursor.value as RecordEntry;
          if (usable(entry)) this.entries.set(entry.key, entry);
          else cursor.delete();
          cursor.continue();
        };
      });
    } catch {
      this.unavailable();
    }
    return this;
  }

  // Keep downloads only for the verified catalog. User choices
  // have their own lifetime and are never treated as proof of plan access.
  async prune(owners: ReadonlyMap<string, string>, deny = false) {
    const discard = (entry: RecordEntry) => {
      if (!usable(entry)) return true;
      if (entry.key.endsWith(".catalog"))
        return deny || entry.key !== "connection." + this.key + ".catalog";
      const [scope, owner, kind] = entry.key.split(".");
      if (scope !== "plan" || (kind !== "meta" && kind !== "income")) return false;
      return !owners.has(owner) || owners.get(owner) !== (entry.value as { revision?: string })?.revision;
    };
    for (const [key, entry] of this.entries) if (discard(entry)) this.entries.delete(key);
    try {
      await transaction("cache", store => {
        const scan = store.openCursor();
        scan.onsuccess = () => {
          const cursor = scan.result;
          if (!cursor) return;
          if (discard(cursor.value)) cursor.delete();
          cursor.continue();
        };
      });
    } catch { this.unavailable(); }
  }

  scope(prefix: string): Settings {
    return {
      read: <T>(name: string) => {
        const entry = this.entries.get(prefix + "." + name);
        return !this.expired && entry && usable(entry) ? entry.value as T : null;
      },
      write: (name, value, persist = true) => {
        if (this.expired) return;
        const key = prefix + "." + name;
        const previous = this.entries.get(key);
        if (previous && usable(previous) && previous.value === value) return;
        const entry = { key, savedAt: Date.now(), value };
        this.entries.set(key, entry);
        if (!persist) return;
        void transaction("cache", store => {
          store.put(entry);
          // Submit the single write before a rapid page reload can cancel it.
          store.transaction.commit?.();
        }).catch(this.unavailable);
      },
    };
  }
}

export async function fingerprint(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function openCache(token: Token, onError: () => void) {
  // A new authorization must verify the account and plan list before reusing data.
  return new BrowserCache(await fingerprint(token.accessToken), token.expiresAt, onError, token.issuedAt ?? 0).load();
}
