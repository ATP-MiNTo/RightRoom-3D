import Dexie from 'dexie';
import { createEmptyProject, type Project } from '@rp/schema';
import { cursorKey, FIRST_SAVE_KEY } from './autosave';
import type { RoomPlannerDb } from './db';

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
}

export async function listProjects(db: RoomPlannerDb): Promise<ProjectSummary[]> {
  const rows = await db.projects.orderBy('updatedAt').reverse().toArray();
  return rows.map(({ id, name, updatedAt }) => ({ id, name, updatedAt }));
}

export async function createProject(db: RoomPlannerDb, name: string): Promise<Project> {
  const project = createEmptyProject(name);
  await db.projects.put({
    id: project.id,
    name,
    updatedAt: new Date().toISOString(),
    doc: project,
  });
  return project;
}

export async function renameProject(db: RoomPlannerDb, id: string, name: string): Promise<void> {
  await db.transaction('rw', db.projects, async () => {
    const row = await db.projects.get(id);
    if (!row) return;
    await db.projects.put({
      ...row,
      name,
      doc: { ...(row.doc as Project), name },
      updatedAt: new Date().toISOString(),
    });
  });
}

/** Removes the document, its history and its cursor in one transaction. */
export async function deleteProject(db: RoomPlannerDb, id: string): Promise<void> {
  await db.transaction('rw', db.projects, db.history, db.meta, async () => {
    await db.projects.delete(id);
    await db.history
      .where('[projectId+seq]')
      .between([id, Dexie.minKey], [id, Dexie.maxKey])
      .delete();
    await db.meta.delete(cursorKey(id));
  });
}

export async function lastProjectId(db: RoomPlannerDb): Promise<string | null> {
  const row = await db.meta.get('lastProject');
  return typeof row?.value === 'string' ? row.value : null;
}

export async function setLastProject(db: RoomPlannerDb, id: string): Promise<void> {
  await db.meta.put({ key: 'lastProject', value: id });
}

export const LAST_EXPORT_KEY = 'lastExportAt';

/** When a `.roomplan` was last exported from this browser (ISO time), or null if never. */
export async function lastExportAt(db: RoomPlannerDb): Promise<string | null> {
  const row = await db.meta.get(LAST_EXPORT_KEY);
  return typeof row?.value === 'string' ? row.value : null;
}

export async function setLastExportAt(db: RoomPlannerDb, at: string): Promise<void> {
  await db.meta.put({ key: LAST_EXPORT_KEY, value: at });
}

export interface BackupDates {
  /** The last `.roomplan` export from this browser, of any project. */
  lastExportAt: string | null;
  /** The first autosave in this browser: the reminder's baseline before any export. */
  firstSaveAt: string | null;
}

/** Both dates the backup reminder needs, in one read. */
export async function backupDates(db: RoomPlannerDb): Promise<BackupDates> {
  const [exported, first] = await db.meta.bulkGet([LAST_EXPORT_KEY, FIRST_SAVE_KEY]);
  const text = (v: unknown) => (typeof v === 'string' ? v : null);
  return { lastExportAt: text(exported?.value), firstSaveAt: text(first?.value) };
}
