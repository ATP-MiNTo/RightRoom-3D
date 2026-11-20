// Storage usage, the quota warning and the backup reminder: the logic only, no React.
// The browser calls (navigator.storage) are wrapped so a missing or failing API gives null.

/** Usage at or above this share of the quota shows the storage warning. */
export const STORAGE_WARN_RATIO = 0.8;
/** A backup older than this is due. */
export const BACKUP_DUE_MS = 7 * 24 * 60 * 60 * 1000;
/** "Remind me tomorrow" hides the backup reminder this long. */
export const BACKUP_SNOOZE_MS = 24 * 60 * 60 * 1000;
/** `localStorage` key of the snooze end (ms since the epoch), per device. */
export const BACKUP_SNOOZE_KEY = 'rp.backupSnoozeUntil';
/** An estimate is reused for this long before the browser is asked again. */
export const ESTIMATE_CACHE_MS = 60 * 1000;
/** The shell checks the storage again after an autosave at most this often. */
export const STORAGE_RECHECK_MS = 5 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

export type StorageLevel = 'ok' | 'warn' | 'unknown';

export interface StorageInfo {
  /** Bytes this site uses. */
  usage: number;
  /** Bytes this site may use. */
  quota: number;
  /** True when the browser granted persistent storage, false when not, null when it cannot say. */
  persisted: boolean | null;
}

const validBytes = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** 'warn' at or above 80% of the quota; 'unknown' without a usable usage or quota. */
export function storageLevel(usage: number | undefined, quota: number | undefined): StorageLevel {
  if (!validBytes(usage) || !validBytes(quota) || quota <= 0 || usage < 0) return 'unknown';
  return usage / quota >= STORAGE_WARN_RATIO ? 'warn' : 'ok';
}

/** Usage as a percentage of the quota with one decimal, or null when unknown. */
export function usagePercent(usage: number, quota: number): number | null {
  if (storageLevel(usage, quota) === 'unknown') return null;
  return Math.round((usage / quota) * 1000) / 10;
}

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];

/** 1024-based sizes with one decimal: `0 B`, `512 B`, `12.3 MB`, `4.2 GB`. */
export function formatBytes(bytes: number): string {
  if (!validBytes(bytes) || bytes < 0) return '?';
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  // 1023.96 KB would round to 1024.0 KB; say 1.0 MB instead
  if (unit > 0 && Math.round(value * 10) / 10 >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  return unit === 0 ? `${Math.round(value)} B` : `${value.toFixed(1)} ${UNITS[unit]}`;
}

/** `Using 12.3 MB of 4.2 GB (0.3%)`, or null when the quota is unknown. */
export function formatUsage(usage: number, quota: number): string | null {
  const percent = usagePercent(usage, quota);
  if (percent === null) return null;
  return `Using ${formatBytes(usage)} of ${formatBytes(quota)} (${percent}%)`;
}

const parseTime = (iso: string | null | undefined): number | null => {
  if (typeof iso !== 'string' || !iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
};

/**
 * The time a backup reminder counts from: the newer of the last export and the first save, each
 * only when it parses. Null when neither does.
 */
export function backupBaseline(
  lastExportAt: string | null | undefined,
  firstSaveAt: string | null | undefined,
): number | null {
  const times = [parseTime(lastExportAt), parseTime(firstSaveAt)].filter(
    (t): t is number => t !== null,
  );
  return times.length ? Math.max(...times) : null;
}

/** Whole days since the baseline, or null without one or when it lies in the future. */
export function backupAgeDays(
  now: number,
  lastExportAt: string | null | undefined,
  firstSaveAt: string | null | undefined,
): number | null {
  const base = backupBaseline(lastExportAt, firstSaveAt);
  if (base === null || base > now) return null;
  return Math.floor((now - base) / DAY_MS);
}

/**
 * True when the reminder to export a backup should show: the newer of the last export and the
 * first save is more than 7 days before `now`, and no snooze runs. Missing or unparsable dates and
 * dates in the future are never due (a clock that was ahead must not nag). A snooze ending more
 * than a day after `now` cannot come from "Remind me tomorrow" on this clock, so it is ignored
 * (a clock set back must not silence the reminder for good).
 */
export function backupDue(
  now: number,
  lastExportAt: string | null | undefined,
  firstSaveAt: string | null | undefined,
  snoozeUntil: number | null | undefined,
): boolean {
  if (!Number.isFinite(now)) return false;
  const base = backupBaseline(lastExportAt, firstSaveAt);
  if (base === null || base > now || now - base <= BACKUP_DUE_MS) return false;
  if (
    typeof snoozeUntil === 'number' &&
    Number.isFinite(snoozeUntil) &&
    snoozeUntil > now &&
    snoozeUntil - now <= BACKUP_SNOOZE_MS
  )
    return false;
  return true;
}

/** Parses the stored snooze end; null when missing or not a number. */
export const parseSnooze = (raw: string): number | null => {
  const n = Number(raw);
  return raw.trim() !== '' && Number.isFinite(n) ? n : null;
};

interface StorageApi {
  estimate?: () => Promise<{ usage?: number; quota?: number }>;
  persisted?: () => Promise<boolean>;
}

const storageApi = (): StorageApi | undefined =>
  (globalThis.navigator as { storage?: StorageApi } | undefined)?.storage;

let cache: { at: number; info: StorageInfo | null } | null = null;
let pending: Promise<StorageInfo | null> | null = null;

/** Forgets the cached estimate, for tests. */
export function resetStorageEstimateCache(): void {
  cache = null;
  pending = null;
}

async function readEstimate(): Promise<StorageInfo | null> {
  const api = storageApi();
  if (typeof api?.estimate !== 'function') return null;
  try {
    const { usage, quota } = await api.estimate();
    if (!validBytes(usage) || !validBytes(quota)) return null;
    let persisted: boolean | null = null;
    try {
      if (typeof api.persisted === 'function') persisted = (await api.persisted()) === true;
    } catch {
      persisted = null;
    }
    return { usage, quota, persisted };
  } catch {
    return null;
  }
}

/**
 * Usage, quota and persistence from `navigator.storage`, or null when the browser cannot say
 * (no API, or it throws). One answer is reused for `ESTIMATE_CACHE_MS`, and callers that ask while
 * the browser is answering share that call.
 */
export function estimateStorage(now: number = Date.now()): Promise<StorageInfo | null> {
  if (cache && now - cache.at >= 0 && now - cache.at < ESTIMATE_CACHE_MS)
    return Promise.resolve(cache.info);
  if (pending) return pending;
  const call = readEstimate().then((info) => {
    cache = { at: now, info };
    if (pending === call) pending = null;
    return info;
  });
  pending = call;
  return call;
}
