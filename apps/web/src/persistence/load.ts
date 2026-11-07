import Dexie from 'dexie';
import {
  parseHistoryEntry,
  parseLibraryItem,
  parseProject,
  type HistoryEntry,
  type LibraryItem,
  type Project,
} from '@rp/schema';
import { HISTORY_CAP } from '../store/history';
import { loadAssets } from './assets';
import { cursorKey } from './autosave';
import type { RoomPlannerDb } from './db';

export interface OpenedProject {
  project: Project;
  entries: HistoryEntry[];
  cursor: number;
  library: LibraryItem[];
}

export const meshAssetHashes = (p: Project): string[] => [
  ...new Set(
    Object.values(p.parts).flatMap((part) =>
      part.shape.kind === 'mesh' ? [part.shape.assetId] : [],
    ),
  ),
];

/**
 * Opens a project with a fixed number of reads: the document, the newest history rows, the
 * cursor and the library in one transaction, then one bulkGet for every mesh asset.
 * Everything is validated; a document that fails validation is reported and never overwritten.
 */
export async function openProject(db: RoomPlannerDb, id: string): Promise<OpenedProject> {
  const [row, rawEntries, cursorRow, libraryRows] = await db.transaction(
    'r',
    db.projects,
    db.history,
    db.meta,
    db.library,
    () =>
      Promise.all([
        db.projects.get(id),
        db.history
          .where('[projectId+seq]')
          .between([id, Dexie.minKey], [id, Dexie.maxKey])
          .reverse()
          .limit(HISTORY_CAP)
          .toArray(),
        db.meta.get(cursorKey(id)),
        db.library.toArray(),
      ]),
  );
  if (!row) throw new Error(`Project ${id} was not found`);
  const project = parseProject(row.doc);
  const entries = rawEntries.reverse().map((e) => parseHistoryEntry(e));
  const library = libraryRows.map((l) => parseLibraryItem(l));
  const lastSeq = entries.length ? entries[entries.length - 1]!.seq : 0;
  const stored = typeof cursorRow?.value === 'number' ? cursorRow.value : lastSeq;
  await loadAssets(db, meshAssetHashes(project));
  return { project, entries, cursor: Math.min(stored, lastSeq), library };
}
