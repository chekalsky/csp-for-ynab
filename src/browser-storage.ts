const PREFIX = "tools-for-ynab.";
export const DISCONNECT_KEY = PREFIX + "disconnect";
export const ACCESS_KEY = PREFIX + "access-changed";
export const ACCOUNT_KEY = PREFIX + "account";

export function browserStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export function tabStorage(): Storage | null {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

// Earlier previews put view preferences and plan data in the tab.
export function clearLegacyTabData() {
  const storage = tabStorage();
  if (!storage) return;
  try {
    for (let i = storage.length - 1; i >= 0; i--) {
      const key = storage.key(i);
      if (key === PREFIX + "last" || key?.startsWith(PREFIX + "cache.")) storage.removeItem(key);
    }
  } catch {
    // Storage may be disabled even if the browser exposes the API.
  }
}

export function canSaveSession(): boolean {
  try {
    const storage = tabStorage();
    if (!storage) return false;
    storage.setItem(PREFIX + "check", "1");
    storage.removeItem(PREFIX + "check");
    return true;
  } catch {
    return false;
  }
}

export function clearAppStorage(storage = tabStorage()): boolean {
  if (!storage) return false;
  try {
    for (let i = storage.length - 1; i >= 0; i--) {
      const key = storage.key(i);
      if (key?.startsWith(PREFIX)) storage.removeItem(key);
    }
    return true;
  } catch {
    return false;
  }
}

// Notify other dashboards without keeping a separate account record.
export function notifyTabs(key: string, value: string): boolean {
  const storage = browserStorage();
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

// A suspended tab can miss storage events. Keep only a non-identifying cutoff
// until every token issued before disconnect has expired.
export function signedOutSince(issuedAt = 0): boolean {
  const storage = browserStorage();
  if (!storage) return false;
  try {
    const cutoff = Number(storage.getItem(DISCONNECT_KEY));
    if (!cutoff) return false;
    if (Date.now() - cutoff >= 7200000) {
      storage.removeItem(DISCONNECT_KEY);
      return false;
    }
    return issuedAt <= cutoff;
  } catch {
    return true;
  }
}

export function disconnectBrowser(): boolean {
  const tabCleared = clearAppStorage();
  const storage = browserStorage();
  if (!storage || !clearAppStorage(storage)) return false;
  try {
    storage.setItem(DISCONNECT_KEY, String(Date.now()));
    return tabCleared;
  } catch {
    return false;
  }
}
