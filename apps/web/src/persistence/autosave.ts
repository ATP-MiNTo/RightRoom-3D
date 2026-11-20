import Dexie from 'dexie';
import type { StoreApi, UseBoundStore } from 'zustand';
import type { ProjectState } from '../store/projectStore';
import { HISTORY_CAP } from '../store/history';
import { mergeJournal } from '../store/journal';
import type { RoomPlannerDb } from './db';

export const cursorKey = (projectId: string): string => `cursor:${projectId}`;
/**
 * `meta` key of the ISO time of the first autosave in this browser. Written once, in the save
 * transaction, only while absent; the backup reminder counts from it until the first export.
 */
export const FIRST_SAVE_KEY = 'firstSaveAt';
let persistRequested = false;

/** Asks once per page load for persistent storage, on the first save. */
async function requestPersistence(): Promise<void> {
  if (persistRequested) return;
  persistRequested = true;
  try {
    await navigator.storage?.persist?.();
  } catch {
    // not available or denied; autosave still works
  }
}

/**
 * Writes the project and its new history rows in one transaction, 500 ms after the last change.
 * A failed write keeps the journal so the next flush retries it, and the app keeps running
 * from memory with an error shown in the save status.
 */
export function startAutosave(
  store: UseBoundStore<StoreApi<ProjectState>>,
  db: RoomPlannerDb,
  delayMs = 500,
): { stop: () => void; flush: () => Promise<void> } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> = Promise.resolve();
  let lastVersion = store.getState().change.version;
  // once a save has seen (or written) firstSaveAt, later saves skip the extra read
  let firstSaveKnown = false;

  const flushNow = async (): Promise<void> => {
    const s = store.getState();
    // Nothing is loaded yet: the placeholder project must never reach storage.
    if (s.change.kind === 'init') return;
    const journal = store.getState().drainJournal();
    const { project, history } = s;
    store.getState().setSaveStatus('saving');
    try {
      await requestPersistence();
      await db.transaction('rw', db.projects, db.history, db.meta, async () => {
        await db.projects.put({
          id: project.id,
          name: project.name,
          updatedAt: new Date().toISOString(),
          doc: project,
        });
        if (journal.deleteAfter !== null) {
          await db.history
            .where('[projectId+seq]')
            .between([project.id, journal.deleteAfter], [project.id, Dexie.maxKey], false, true)
            .delete();
        }
        if (journal.puts.length) await db.history.bulkPut(journal.puts);
        const oldest = history.entries[0]?.seq;
        if (oldest !== undefined && history.lastSeq - oldest + 1 >= HISTORY_CAP) {
          await db.history
            .where('[projectId+seq]')
            .between([project.id, Dexie.minKey], [project.id, oldest], true, false)
            .delete();
        }
        await db.meta.put({ key: cursorKey(project.id), value: history.cursor });
        await db.meta.put({ key: 'lastProject', value: project.id });
        if (!firstSaveKnown && !(await db.meta.get(FIRST_SAVE_KEY)))
          await db.meta.put({ key: FIRST_SAVE_KEY, value: new Date().toISOString() });
      });
      firstSaveKnown = true;
      if (store.getState().change.version === s.change.version)
        store.getState().setSaveStatus('saved');
    } catch (e) {
      // Put the rows back in front of anything committed meanwhile.
      store.setState({ journal: mergeJournal(journal, store.getState().journal) });
      store.getState().setSaveStatus('error', e instanceof Error ? e.message : 'Saving failed');
    }
  };

  const flush = (): Promise<void> => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    running = running.then(flushNow);
    return running;
  };

  const unsubscribe = store.subscribe((s) => {
    if (s.change.version === lastVersion) return;
    lastVersion = s.change.version;
    if (s.change.kind === 'load' || s.change.kind === 'init') return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void flush(), delayMs);
  });

  return {
    flush,
    stop: () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    },
  };
}
