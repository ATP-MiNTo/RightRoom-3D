import type { Id, LibraryItem } from '@rp/schema';
import { getDb } from '../../persistence/db';
import { deleteLibraryItem, putLibraryItem } from '../../persistence/library';
import { guarded } from '../../persistence/storage';
import { useUiStore } from '../../store/uiStore';
import { detachLibraryCopies } from '../actions';
import { useLibrary } from './libraryStore';
import { withThumbnail } from './thumbnail';

/**
 * Writes an item to IndexedDB and then to the library store. With `thumbnail`, a fresh thumbnail
 * of its parts is drawn and stored first. Returns the stored item, or null when the write failed
 * (the message banner says so). Makes no project commit.
 */
export async function storeLibraryItem(
  item: LibraryItem,
  opts: { thumbnail: boolean },
): Promise<LibraryItem | null> {
  const next = opts.thumbnail ? await withThumbnail(item) : item;
  const ok = await guarded('Could not save the library item', () => putLibraryItem(getDb(), next));
  if (ok === null) return null;
  useLibrary.getState().upsert(next);
  return next;
}

/**
 * Renames an item and sets its category and tags. Placed copies keep their own object names:
 * a rename only changes what new placements are called. An item without a thumbnail (saved
 * before thumbnails existed) gets one. No history entry.
 */
export async function editLibraryItem(
  id: Id,
  meta: { name: string; category: string; tags: string[] },
): Promise<LibraryItem | null> {
  const current = useLibrary.getState().items.find((i) => i.id === id);
  if (!current) return null;
  const name = meta.name.trim();
  if (!name) {
    useUiStore.getState().setMessage('A library item needs a name');
    return null;
  }
  const next: LibraryItem = {
    ...current,
    name,
    category: meta.category.trim() || current.category,
    tags: meta.tags,
  };
  return storeLibraryItem(next, { thumbnail: !current.thumbnailAssetId });
}

/**
 * Deletes an item from the shared library (and its thumbnail when nothing else uses it), then
 * detaches its copies in the open project in one recorded commit. Copies in other projects are
 * detached when those projects are next opened (`syncLinkedItems`). Returns false when the
 * delete failed; nothing is changed then.
 */
export async function removeLibraryItem(id: Id): Promise<boolean> {
  const item = useLibrary.getState().items.find((i) => i.id === id);
  if (!item) return false;
  const ok = await guarded('Could not delete the library item', () =>
    deleteLibraryItem(getDb(), id),
  );
  if (ok === null) return false;
  useLibrary.getState().remove(id);
  detachLibraryCopies(id, item.name);
  return true;
}
