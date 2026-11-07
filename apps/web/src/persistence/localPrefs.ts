// Per-device UI preferences in localStorage. This is the only place the app touches it.
// Keep this file free of imports from store/ and app/ so any store can use it.

/** Reads and parses a value. Returns `fallback` when the key is missing, storage is blocked or `parse` throws. */
export function readLocal<T>(key: string, parse: (raw: string) => T, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) return parse(raw);
  } catch {
    // storage blocked or the value is corrupt: use the fallback
  }
  return fallback;
}

/** Writes a value. Returns false when storage is blocked or full. */
export function writeLocal(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
