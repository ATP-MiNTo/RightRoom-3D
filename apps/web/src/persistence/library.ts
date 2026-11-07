import { parseLibraryItem, type LibraryItem } from '@rp/schema';
import type { RoomPlannerDb } from './db';

export async function listLibrary(db: RoomPlannerDb): Promise<LibraryItem[]> {
  return (await db.library.toArray()).map((r) => parseLibraryItem(r));
}

export async function putLibraryItem(db: RoomPlannerDb, item: LibraryItem): Promise<void> {
  await db.library.put(item);
}

export async function getLibraryItem(
  db: RoomPlannerDb,
  id: string,
): Promise<LibraryItem | undefined> {
  const row = await db.library.get(id);
  return row ? parseLibraryItem(row) : undefined;
}
