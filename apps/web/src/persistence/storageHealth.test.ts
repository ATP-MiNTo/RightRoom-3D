import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BACKUP_DUE_MS,
  BACKUP_SNOOZE_MS,
  ESTIMATE_CACHE_MS,
  backupAgeDays,
  backupBaseline,
  backupDue,
  estimateStorage,
  formatBytes,
  formatUsage,
  parseSnooze,
  resetStorageEstimateCache,
  storageLevel,
  usagePercent,
} from './storageHealth';

const GB = 1024 ** 3;
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-11-20T12:00:00.000Z');
const iso = (t: number) => new Date(t).toISOString();

afterEach(() => {
  vi.unstubAllGlobals();
  resetStorageEstimateCache();
});

describe('storageLevel', () => {
  it('warns from 80% of the quota', () => {
    expect(storageLevel(799, 1000)).toBe('ok');
    expect(storageLevel(79.9, 100)).toBe('ok');
    expect(storageLevel(80, 100)).toBe('warn');
    expect(storageLevel(100, 100)).toBe('warn');
    expect(storageLevel(150, 100)).toBe('warn');
    expect(storageLevel(0, 100)).toBe('ok');
  });

  it('is unknown without a usable quota or usage', () => {
    expect(storageLevel(10, 0)).toBe('unknown');
    expect(storageLevel(10, undefined)).toBe('unknown');
    expect(storageLevel(undefined, 100)).toBe('unknown');
    expect(storageLevel(-1, 100)).toBe('unknown');
    expect(storageLevel(10, Number.NaN)).toBe('unknown');
    expect(storageLevel(10, Number.POSITIVE_INFINITY)).toBe('unknown');
  });
});

describe('formatBytes and formatUsage', () => {
  it('uses 1024-based units with one decimal', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(12.3 * 1024 ** 2)).toBe('12.3 MB');
    expect(formatBytes(4.2 * GB)).toBe('4.2 GB');
    expect(formatBytes(1024 ** 2 - 1)).toBe('1.0 MB');
    expect(formatBytes(-1)).toBe('?');
    expect(formatBytes(Number.NaN)).toBe('?');
  });

  it('says how much of the quota is used', () => {
    expect(formatUsage(12.3 * 1024 ** 2, 4.2 * GB)).toBe('Using 12.3 MB of 4.2 GB (0.3%)');
    expect(formatUsage(85, 100)).toBe('Using 85 B of 100 B (85%)');
    expect(formatUsage(1, 0)).toBeNull();
    expect(usagePercent(1, 0)).toBeNull();
    expect(usagePercent(799, 1000)).toBe(79.9);
  });
});

describe('backupDue', () => {
  it('is due only when the newest date is more than 7 days old', () => {
    expect(backupDue(NOW, null, iso(NOW - BACKUP_DUE_MS), null)).toBe(false);
    expect(backupDue(NOW, null, iso(NOW - BACKUP_DUE_MS - 1), null)).toBe(true);
    expect(backupDue(NOW, iso(NOW - 8 * DAY), null, null)).toBe(true);
    expect(backupDue(NOW, iso(NOW - 6 * DAY), iso(NOW - 30 * DAY), null)).toBe(false);
    // the newer of the two counts, whichever it is
    expect(backupDue(NOW, iso(NOW - 30 * DAY), iso(NOW - DAY), null)).toBe(false);
  });

  it('is never due without dates or with unparsable ones', () => {
    expect(backupDue(NOW, null, null, null)).toBe(false);
    expect(backupDue(NOW, 'soon', '', null)).toBe(false);
    expect(backupDue(NOW, 'garbage', iso(NOW - 9 * DAY), null)).toBe(true);
    expect(backupDue(Number.NaN, null, iso(NOW - 9 * DAY), null)).toBe(false);
  });

  it('is not due for a date in the future', () => {
    expect(backupDue(NOW, iso(NOW + DAY), iso(NOW - 30 * DAY), null)).toBe(false);
    expect(backupDue(NOW, null, iso(NOW + 1), null)).toBe(false);
    expect(backupAgeDays(NOW, null, iso(NOW + 1))).toBeNull();
  });

  it('waits while a snooze runs', () => {
    const old = iso(NOW - 10 * DAY);
    expect(backupDue(NOW, old, null, NOW + BACKUP_SNOOZE_MS)).toBe(false);
    expect(backupDue(NOW, old, null, NOW + 1)).toBe(false);
    expect(backupDue(NOW, old, null, NOW)).toBe(true);
    expect(backupDue(NOW, old, null, NOW - 1)).toBe(true);
  });

  it('ignores a snooze longer than a day, as after a clock set back', () => {
    const old = iso(NOW - 10 * DAY);
    expect(backupDue(NOW, old, null, NOW + BACKUP_SNOOZE_MS + 1)).toBe(true);
    expect(backupDue(NOW, old, null, Number.NaN)).toBe(true);
  });

  it('counts whole days from the baseline', () => {
    expect(backupAgeDays(NOW, iso(NOW - 8 * DAY - 5), null)).toBe(8);
    expect(backupAgeDays(NOW, null, null)).toBeNull();
    expect(backupBaseline('x', null)).toBeNull();
  });

  it('parses the stored snooze', () => {
    expect(parseSnooze('123')).toBe(123);
    expect(parseSnooze('')).toBeNull();
    expect(parseSnooze('soon')).toBeNull();
  });
});

describe('estimateStorage', () => {
  it('returns null without navigator.storage.estimate', async () => {
    vi.stubGlobal('navigator', {});
    expect(await estimateStorage(NOW)).toBeNull();
  });

  it('returns null when the estimate throws or has no quota', async () => {
    vi.stubGlobal('navigator', { storage: { estimate: () => Promise.reject(new Error('no')) } });
    expect(await estimateStorage(NOW)).toBeNull();
    resetStorageEstimateCache();
    vi.stubGlobal('navigator', { storage: { estimate: () => Promise.resolve({ usage: 1 }) } });
    expect(await estimateStorage(NOW)).toBeNull();
  });

  it('reads usage, quota and persistence, and caches them for a minute', async () => {
    const estimate = vi.fn(() => Promise.resolve({ usage: 85, quota: 100 }));
    const persisted = vi.fn(() => Promise.resolve(true));
    vi.stubGlobal('navigator', { storage: { estimate, persisted } });
    const [a, b] = await Promise.all([estimateStorage(NOW), estimateStorage(NOW)]);
    expect(a).toEqual({ usage: 85, quota: 100, persisted: true });
    expect(b).toBe(a);
    expect(await estimateStorage(NOW + ESTIMATE_CACHE_MS - 1)).toBe(a);
    expect(estimate).toHaveBeenCalledTimes(1);
    await estimateStorage(NOW + ESTIMATE_CACHE_MS);
    expect(estimate).toHaveBeenCalledTimes(2);
  });

  it('reports unknown persistence when persisted is missing or throws', async () => {
    vi.stubGlobal('navigator', {
      storage: { estimate: () => Promise.resolve({ usage: 1, quota: 2 }) },
    });
    expect((await estimateStorage(NOW))?.persisted).toBeNull();
    resetStorageEstimateCache();
    vi.stubGlobal('navigator', {
      storage: {
        estimate: () => Promise.resolve({ usage: 1, quota: 2 }),
        persisted: () => Promise.reject(new Error('no')),
      },
    });
    expect((await estimateStorage(NOW))?.persisted).toBeNull();
  });
});
