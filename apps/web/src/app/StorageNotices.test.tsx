import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomPlannerDb, setDbForTests } from '../persistence/db';
import { FIRST_SAVE_KEY } from '../persistence/autosave';
import { setLastExportAt } from '../persistence/projects';
import {
  BACKUP_SNOOZE_KEY,
  BACKUP_SNOOZE_MS,
  STORAGE_RECHECK_MS,
  resetStorageEstimateCache,
} from '../persistence/storageHealth';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { StorageNotices, StorageUsageLine } from './StorageNotices';

const DAY = 24 * 60 * 60 * 1000;
let db: RoomPlannerDb;
let n = 0;

/**
 * Gives jsdom's navigator a `storage` (jsdom has none). The real navigator stays, because Dexie
 * reads `navigator.userAgent` from it; afterEach removes the property again.
 */
const withStorage = (storage: unknown) =>
  Object.defineProperty(navigator, 'storage', { configurable: true, value: storage });

function stubStorage(usage: number, quota: number, persisted = true) {
  const estimate = vi.fn(() => Promise.resolve({ usage, quota }));
  withStorage({ estimate, persisted: () => Promise.resolve(persisted) });
  return estimate;
}

beforeEach(() => {
  db = new RoomPlannerDb(`notices-${n++}`);
  setDbForTests(db);
  localStorage.clear();
  resetStorageEstimateCache();
  useUiStore.setState({ storageNoticeDismissed: false, backupCheck: 0 });
});
afterEach(async () => {
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'storage');
  setDbForTests(null);
  db.close();
  await db.delete();
});

describe('StorageNotices: storage warning', () => {
  it('shows nothing below 80% or without navigator.storage', async () => {
    stubStorage(79, 100);
    const { unmount } = render(<StorageNotices onExport={() => undefined} />);
    await act(async () => {});
    expect(screen.queryByTestId('storage-notice')).toBeNull();
    unmount();
    resetStorageEstimateCache();
    withStorage(undefined);
    render(<StorageNotices onExport={() => undefined} />);
    await act(async () => {});
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('warns at 80% and can be dismissed for the session', async () => {
    stubStorage(85, 100);
    const { unmount } = render(<StorageNotices onExport={() => undefined} />);
    const notice = await screen.findByTestId('storage-notice');
    expect(notice).toHaveAttribute('role', 'status');
    expect(notice).toHaveTextContent('Storage is 85% full.');
    expect(notice).toHaveTextContent(/delete projects and materials you no longer use/);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByTestId('storage-notice')).toBeNull();
    unmount();
    // a remount (the shell swapped) does not bring it back
    render(<StorageNotices onExport={() => undefined} />);
    await act(async () => {});
    expect(screen.queryByTestId('storage-notice')).toBeNull();
  });

  it('checks again after an autosave only once five minutes have passed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.parse('2026-11-20T12:00:00Z'));
    const estimate = stubStorage(10, 100);
    render(<StorageNotices onExport={() => undefined} />);
    await act(async () => {});
    expect(estimate).toHaveBeenCalledTimes(1);
    const save = () =>
      act(async () => {
        useProjectStore.getState().setSaveStatus('saving');
        useProjectStore.getState().setSaveStatus('saved');
      });
    vi.setSystemTime(Date.now() + STORAGE_RECHECK_MS - 1);
    await save();
    expect(estimate).toHaveBeenCalledTimes(1);
    stubStorage(90, 100);
    vi.setSystemTime(Date.now() + 1);
    await save();
    expect(await screen.findByTestId('storage-notice')).toHaveTextContent('90% full');
  });
});

describe('StorageNotices: backup reminder', () => {
  beforeEach(() => stubStorage(1, 100));

  it('does not remind within 7 days of the first save', async () => {
    await db.meta.put({ key: FIRST_SAVE_KEY, value: new Date(Date.now() - 6 * DAY).toISOString() });
    render(<StorageNotices onExport={() => undefined} />);
    await act(async () => {});
    expect(screen.queryByTestId('backup-notice')).toBeNull();
  });

  it('reminds after 7 days without an export, and Export… opens the projects', async () => {
    await db.meta.put({ key: FIRST_SAVE_KEY, value: new Date(Date.now() - 9 * DAY).toISOString() });
    const onExport = vi.fn();
    render(<StorageNotices onExport={onExport} />);
    const notice = await screen.findByTestId('backup-notice');
    expect(notice).toHaveAttribute('role', 'status');
    expect(notice).toHaveTextContent('No backup yet');
    expect(notice).toHaveTextContent('for 9 days. Export a .roomplan backup.');
    fireEvent.click(screen.getByTestId('backup-notice-export'));
    expect(onExport).toHaveBeenCalledOnce();
  });

  it('names the age of the last backup and goes away after an export, without a reload', async () => {
    await setLastExportAt(db, new Date(Date.now() - 10 * DAY).toISOString());
    render(<StorageNotices onExport={() => undefined} />);
    expect(await screen.findByTestId('backup-notice')).toHaveTextContent(
      'Your last backup was 10 days ago. Export a .roomplan backup.',
    );
    await setLastExportAt(db, new Date().toISOString());
    act(() => useUiStore.getState().bumpBackupCheck());
    await waitFor(() => expect(screen.queryByTestId('backup-notice')).toBeNull());
  });

  it('Remind me tomorrow snoozes it for a day on this device', async () => {
    await setLastExportAt(db, new Date(Date.now() - 10 * DAY).toISOString());
    const { unmount } = render(<StorageNotices onExport={() => undefined} />);
    fireEvent.click(await screen.findByTestId('backup-notice-snooze'));
    await waitFor(() => expect(screen.queryByTestId('backup-notice')).toBeNull());
    const until = Number(localStorage.getItem(BACKUP_SNOOZE_KEY));
    expect(until - Date.now()).toBeGreaterThan(BACKUP_SNOOZE_MS - 5000);
    expect(until - Date.now()).toBeLessThanOrEqual(BACKUP_SNOOZE_MS);
    unmount();
    render(<StorageNotices onExport={() => undefined} />);
    await act(async () => {});
    expect(screen.queryByTestId('backup-notice')).toBeNull();
  });
});

describe('StorageUsageLine', () => {
  it('shows usage and persistence as text', async () => {
    stubStorage(12.3 * 1024 ** 2, 4.2 * 1024 ** 3, false);
    render(<StorageUsageLine />);
    expect(await screen.findByTestId('storage-usage')).toHaveTextContent(
      'Storage: Using 12.3 MB of 4.2 GB (0.3%). Persistent storage not granted',
    );
  });

  it('renders nothing when the browser cannot say', async () => {
    withStorage(undefined);
    render(<StorageUsageLine />);
    await act(async () => {});
    expect(screen.queryByTestId('storage-usage')).toBeNull();
  });
});
