import type { HistoryEntry } from '@rp/schema';

/** What still has to reach IndexedDB. Drained by autosave. */
export interface Journal {
  puts: HistoryEntry[];
  /** Delete history rows with seq above this value (a commit after undo drops the redo branch). */
  deleteAfter: number | null;
}

export const freshJournal = (): Journal => ({ puts: [], deleteAfter: null });

/**
 * Combines a journal with one recorded after it. The lowest truncation point wins, and rows of
 * the older journal above the newer truncation point belong to an abandoned branch, so they go.
 */
export function mergeJournal(older: Journal, newer: Journal): Journal {
  const { deleteAfter } = newer;
  const kept = deleteAfter === null ? older.puts : older.puts.filter((p) => p.seq <= deleteAfter);
  const lowest =
    older.deleteAfter === null || deleteAfter === null
      ? (older.deleteAfter ?? deleteAfter)
      : Math.min(older.deleteAfter, deleteAfter);
  return { puts: [...kept, ...newer.puts], deleteAfter: lowest };
}
