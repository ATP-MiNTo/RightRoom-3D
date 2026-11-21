import { parseLibraryItem, type LibraryItem } from '@rp/schema';
import type { RoomPlannerDb } from './db';

export async function listLibrary(db: RoomPlannerDb): Promise<LibraryItem[]> {
  return (await db.library.toArray()).map((r) => parseLibraryItem(r));
}

/**
 * Deletes the thumbnail asset `hash` unless some other library item or a material still names it
 * (assets are content addressed, so two items with the same look share one thumbnail). Projects
 * never name a thumbnail: their only asset references are mesh parts, which point at GLBs.
 * Runs inside the caller's read-write transaction over library, materials and assets.
 */
async function dropThumbnailIfUnused(db: RoomPlannerDb, hash: string, owner: string) {
  const [items, materials] = await Promise.all([db.library.toArray(), db.materials.toArray()]);
  const used =
    items.some((i) => i.id !== owner && JSON.stringify(i).includes(hash)) ||
    materials.some((m) => JSON.stringify(m).includes(hash));
  if (!used) await db.assets.delete(hash);
}

/**
 * Stores an item, new or changed, in one transaction. A thumbnail the item no longer uses is
 * deleted when nothing else names it.
 */
export async function putLibraryItem(db: RoomPlannerDb, item: LibraryItem): Promise<void> {
  await db.transaction('rw', db.library, db.materials, db.assets, async () => {
    const before = await db.library.get(item.id);
    await db.library.put(item);
    const old = before?.thumbnailAssetId;
    if (old && old !== item.thumbnailAssetId) await dropThumbnailIfUnused(db, old, item.id);
  });
}

/**
 * Removes an item and, when nothing else names it, its thumbnail, in one transaction. Mesh assets
 * stay: copies placed in projects still draw them. Returns false when there was no such item.
 */
export async function deleteLibraryItem(db: RoomPlannerDb, id: string): Promise<boolean> {
  return db.transaction('rw', db.library, db.materials, db.assets, async () => {
    const row = await db.library.get(id);
    if (!row) return false;
    await db.library.delete(id);
    if (row.thumbnailAssetId) await dropThumbnailIfUnused(db, row.thumbnailAssetId, id);
    return true;
  });
}

export async function getLibraryItem(
  db: RoomPlannerDb,
  id: string,
): Promise<LibraryItem | undefined> {
  const row = await db.library.get(id);
  return row ? parseLibraryItem(row) : undefined;
}
