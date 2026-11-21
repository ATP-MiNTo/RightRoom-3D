import { newId, type Id, type LibraryItem, type PartTemplate } from '@rp/schema';
import { getDb } from '../persistence/db';
import { putAsset } from '../persistence/assets';
import { guarded } from '../persistence/storage';
import { useLibrary } from '../objects/library/libraryStore';
import { storeLibraryItem } from '../objects/library/libraryOps';
import { propagateLibraryItem } from '../objects/actions';
import { EMPTY_MESSAGE, bakeShapes } from './bake';
import { useMaker } from './makerStore';

export type SaveResult = { ok: true; item: LibraryItem } | { ok: false; error: string };

const STRETCH = { mode: 'stretch', anchor: 'min' } as const;

/** The item's one mesh part: the baked GLB, sized to the result's bounds. */
function meshPart(name: string, assetId: Id, dims: LibraryItem['dims']): PartTemplate {
  return {
    name,
    shape: { kind: 'mesh', assetId, size: { x: dims.w, y: dims.h, z: dims.d } },
    position: { x: 0, y: Math.round(dims.h / 2), z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    resize: { x: STRETCH, y: STRETCH, z: STRETCH },
  };
}

/**
 * Bakes the maker's shapes to a GLB asset and saves them as a library item: a new one, or the item
 * being edited (same id), whose linked copies are then rewritten. Refuses an empty result.
 */
export async function saveToLibrary(name: string): Promise<SaveResult> {
  const { shapes, itemId } = useMaker.getState();
  const existing = itemId ? useLibrary.getState().items.find((i) => i.id === itemId) : undefined;
  let baked;
  try {
    baked = await bakeShapes(shapes);
  } catch (e) {
    return {
      ok: false,
      error: `Could not build the model: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
  if (!baked) return { ok: false, error: EMPTY_MESSAGE };

  const hash = await guarded('Could not store the model', () =>
    putAsset(getDb(), baked.glb, 'model/gltf-binary'),
  );
  if (hash === null) return { ok: false, error: 'Could not store the model.' };

  const item: LibraryItem = {
    id: existing?.id ?? newId(),
    name,
    category: existing?.category ?? 'furniture',
    tags: existing?.tags ?? [],
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    dims: baked.dims,
    parts: [meshPart(name, hash, baked.dims)],
    ...(existing?.mirrorX ? { mirrorX: true } : {}),
    maker: { version: 1, shapes: structuredClone(shapes) },
  };
  // a fresh top-down thumbnail of the baked part; the item keeps none when one cannot be drawn
  const stored = await storeLibraryItem(item, { thumbnail: true });
  if (stored === null) return { ok: false, error: 'Could not save the library item.' };
  if (existing) propagateLibraryItem(stored);
  return { ok: true, item: stored };
}
