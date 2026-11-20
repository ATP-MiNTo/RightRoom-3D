import { useEffect, useState } from 'react';
import { getDb } from '../persistence/db';
import { readLocal, writeLocal } from '../persistence/localPrefs';
import { backupDates, type BackupDates } from '../persistence/projects';
import {
  BACKUP_SNOOZE_KEY,
  BACKUP_SNOOZE_MS,
  STORAGE_RECHECK_MS,
  backupAgeDays,
  backupDue,
  estimateStorage,
  formatUsage,
  parseSnooze,
  storageLevel,
  usagePercent,
  type StorageInfo,
} from '../persistence/storageHealth';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

/** The backup dates, or nulls when the database cannot be read (the reminder then stays quiet). */
const readDates = (): Promise<BackupDates> =>
  backupDates(getDb()).catch(() => ({ lastExportAt: null, firstSaveAt: null }));

/**
 * The storage estimate, read when the component mounts and, with `recheckOnSave`, again after an
 * autosave once `STORAGE_RECHECK_MS` has passed since the last check (never per frame or key).
 * `estimateStorage` caches the browser's answer for a minute.
 */
export function useStorageInfo(recheckOnSave = false): StorageInfo | null {
  const [info, setInfo] = useState<StorageInfo | null>(null);
  useEffect(() => {
    let live = true;
    let last = 0;
    const check = () => {
      last = Date.now();
      void estimateStorage().then((i) => {
        if (live) setInfo(i);
      });
    };
    check();
    const unsubscribe = recheckOnSave
      ? useProjectStore.subscribe((s, prev) => {
          if (s.saveStatus !== 'saved' || prev.saveStatus === 'saved') return;
          if (Date.now() - last < STORAGE_RECHECK_MS) return;
          check();
          // a long session can cross the 7-day line too
          useUiStore.getState().bumpBackupCheck();
        })
      : undefined;
    return () => {
      live = false;
      unsubscribe?.();
    };
  }, [recheckOnSave]);
  return info;
}

export interface BackupState extends BackupDates {
  /** When the dates were read; the reminder is judged at this time. */
  readAt: number;
  /** The snooze end stored on this device, or null. */
  snoozeUntil: number | null;
}

/**
 * The backup dates and the snooze, read on mount and again whenever `backupCheck` is raised
 * (after an export, a snooze or a storage re-check).
 */
export function useBackupDates(): BackupState | null {
  const check = useUiStore((s) => s.backupCheck);
  const [dates, setDates] = useState<BackupState | null>(null);
  useEffect(() => {
    let live = true;
    void readDates().then((d) => {
      if (live)
        setDates({
          ...d,
          readAt: Date.now(),
          snoozeUntil: readLocal(BACKUP_SNOOZE_KEY, parseSnooze, null),
        });
    });
    return () => {
      live = false;
    };
  }, [check]);
  return dates;
}

const persistText = (persisted: boolean | null): string =>
  persisted === true
    ? 'Persistent storage granted.'
    : persisted === false
      ? 'Persistent storage not granted: the browser may clear it when the disk runs low.'
      : 'Persistent storage status unknown.';

/** The phone sidebar's one read-only usage line; nothing when the browser cannot say. */
export function StorageUsageLine() {
  const info = useStorageInfo();
  const text = info && formatUsage(info.usage, info.quota);
  if (!info || !text) return null;
  return (
    <p className="site-summary" data-testid="storage-usage">
      Storage: {text}. {persistText(info.persisted)}
    </p>
  );
}

/** The Storage section of the Projects dialog: usage, a meter, persistence and the last backup. */
export function StorageSection() {
  const info = useStorageInfo();
  const dates = useBackupDates();
  const text = info && formatUsage(info.usage, info.quota);
  const warn = info !== null && storageLevel(info.usage, info.quota) === 'warn';
  const percent = info ? usagePercent(info.usage, info.quota) : null;
  const exported = dates?.lastExportAt ? new Date(dates.lastExportAt) : null;
  return (
    <section className="storage-section" aria-label="Storage" data-testid="storage-section">
      <h4>Storage</h4>
      {text && percent !== null ? (
        <>
          <p data-testid="storage-usage" className={warn ? 'storage-warn' : undefined}>
            {text}
            {warn &&
              '. Storage is nearly full: export .roomplan backups, then delete projects and materials you no longer use.'}
          </p>
          <div
            className={`storage-meter${warn ? ' warn' : ''}`}
            role="meter"
            aria-label="Storage used"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <span style={{ width: `${Math.min(100, percent)}%` }} />
          </div>
          <p className="hint" data-testid="storage-persisted">
            {persistText(info.persisted)}
          </p>
        </>
      ) : (
        <p className="hint" data-testid="storage-usage">
          {info === null ? 'This browser does not report its storage use.' : 'Checking storage…'}
        </p>
      )}
      <p className="hint" data-testid="storage-last-backup">
        {dates === null
          ? ''
          : exported && !Number.isNaN(exported.getTime())
            ? `Last backup: ${exported.toLocaleDateString()}. Export on a project above makes a new one.`
            : 'No backup yet. Export on a project above saves it as a .roomplan file.'}
      </p>
    </section>
  );
}

/**
 * The desktop shell's storage notices (inside its `.shell-notices` stack): the storage warning at 80% of the quota (dismissed for the
 * session) and the 7-day backup reminder (snoozed for a day per device). Neither blocks editing.
 */
export function StorageNotices({ onExport }: { onExport: () => void }) {
  const info = useStorageInfo(true);
  const dates = useBackupDates();
  const dismissed = useUiStore((s) => s.storageNoticeDismissed);
  const warn = !dismissed && info !== null && storageLevel(info.usage, info.quota) === 'warn';
  const due =
    dates !== null &&
    backupDue(dates.readAt, dates.lastExportAt, dates.firstSaveAt, dates.snoozeUntil);
  const days = dates && backupAgeDays(dates.readAt, dates.lastExportAt, dates.firstSaveAt);
  if (!warn && !due) return null;
  return (
    <>
      {warn && (
        <div className="guard-notice shell-notice" role="status" data-testid="storage-notice">
          <span>
            Storage is {usagePercent(info.usage, info.quota)}% full. Export .roomplan backups, then
            delete projects and materials you no longer use.
          </span>
          <button
            type="button"
            className="guard-notice-close"
            aria-label="Dismiss"
            data-testid="storage-notice-dismiss"
            onClick={() => useUiStore.getState().dismissStorageNotice()}
          >
            ×
          </button>
        </div>
      )}
      {due && (
        <div className="guard-notice shell-notice" role="status" data-testid="backup-notice">
          <span>
            {dates.lastExportAt
              ? `Your last backup was ${days} days ago.`
              : `No backup yet: your projects have been only in this browser for ${days} days.`}{' '}
            Export a .roomplan backup.
          </span>
          <button type="button" data-testid="backup-notice-export" onClick={onExport}>
            Export…
          </button>
          <button
            type="button"
            data-testid="backup-notice-snooze"
            onClick={() => {
              writeLocal(BACKUP_SNOOZE_KEY, String(Date.now() + BACKUP_SNOOZE_MS));
              useUiStore.getState().bumpBackupCheck();
            }}
          >
            Remind me tomorrow
          </button>
        </div>
      )}
    </>
  );
}
