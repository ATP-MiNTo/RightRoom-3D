import { create } from 'zustand';
import {
  createColorMaterial,
  materialSchema,
  newId,
  type CalibrationSettings,
  type Id,
  type Material,
} from '@rp/schema';
import { roundMm, type Mm } from '@rp/units';
import { getDb } from '../persistence/db';
import { deleteMaterial, listMaterials, putMaterial } from '../persistence/materials';
import { guarded } from '../persistence/storage';

/**
 * Library-global materials, keyed by id. Like library items they are edited outside the project
 * commit pipeline: no history entry, no undo, and they are written straight to IndexedDB.
 */
export const useMaterials = create<{
  items: Record<Id, Material>;
  loaded: boolean;
  set: (materials: Material[]) => void;
}>()((set) => ({
  items: {},
  loaded: false,
  set: (materials) =>
    set({ items: Object.fromEntries(materials.map((m) => [m.id, m])), loaded: true }),
}));

/** Per-entity selector: a component re-renders only when its own material changes. */
export const useMaterial = (id: Id | undefined): Material | undefined =>
  useMaterials((s) => (id === undefined ? undefined : s.items[id]));

/** The ids in the order the list shows them: by name, then id. */
export const selectMaterialIds = (items: Record<Id, Material>): Id[] =>
  Object.values(items)
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .map((m) => m.id);

export const FALLBACK_MATERIAL_HEX = '#cccccc';

/** The flat colour to draw a material with; photo materials and missing ones fall back to grey. */
export function materialColorHex(material: Material | undefined): string {
  return material?.source.kind === 'color' ? material.source.hex : FALLBACK_MATERIAL_HEX;
}

/** What a calibrated photo material is made of; the popup builds it and `addPhotoMaterial` and `updatePhotoMaterial` store it. */
export interface PhotoMaterialInput {
  name: string;
  originalAssetId: string;
  albedoAssetId: string;
  /** Absent when the material has no relief. */
  normalAssetId?: string;
  realSize: { w: Mm; h: Mm };
  tiling: 'repeat' | 'mirror' | 'stretch';
  calibration: CalibrationSettings;
  roughness: number;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Reads every stored material into the store. Safe to call again; it replaces the list. */
export async function loadMaterials(): Promise<void> {
  const list = await guarded('Could not read materials', () => listMaterials(getDb()));
  useMaterials.getState().set(list ?? []);
}

let queue: Promise<unknown> = Promise.resolve();
/** Runs material writes one after another, so each edit builds on the previous one's result. */
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

/** Writes first, then updates state, so the list never shows a material that was not saved. */
async function save(material: Material): Promise<boolean> {
  const ok = await guarded('Could not save the material', async () => {
    await putMaterial(getDb(), material);
    return true;
  });
  if (!ok) return false;
  useMaterials.setState((s) => ({ items: { ...s.items, [material.id]: material } }));
  return true;
}

export function addColorMaterial(name: string, hex: string, roughness: number): Promise<Id | null> {
  const material = createColorMaterial(newId(), name.trim(), hex.toLowerCase(), clamp01(roughness));
  return enqueue(async () => ((await save(material)) ? material.id : null));
}

/** Replaces fields of a stored material. `source` is replaced whole; the id never changes. */
export function updateMaterial(id: Id, patch: Partial<Omit<Material, 'id'>>): Promise<boolean> {
  return enqueue(async () => {
    const current = useMaterials.getState().items[id];
    if (!current) return false;
    const next: Material = { ...current, ...patch, id };
    if (patch.roughness !== undefined) next.roughness = clamp01(patch.roughness);
    return save(next);
  });
}

function photoMaterial(id: Id, input: PhotoMaterialInput): Material {
  const { normalAssetId, realSize } = input;
  return materialSchema.parse({
    id,
    name: input.name.trim(),
    roughness: clamp01(input.roughness),
    source: {
      kind: 'photo',
      originalAssetId: input.originalAssetId,
      albedoAssetId: input.albedoAssetId,
      ...(normalAssetId ? { normalAssetId } : {}),
      realSize: { w: roundMm(realSize.w), h: roundMm(realSize.h) },
      tiling: input.tiling,
      calibration: input.calibration,
    },
  });
}

/** Stores a new photo material built from baked assets. Resolves to its id, or null on failure. */
export function addPhotoMaterial(input: PhotoMaterialInput): Promise<Id | null> {
  return enqueue(async () => {
    const built = await guarded('Could not save the material', () =>
      Promise.resolve(photoMaterial(newId(), input)),
    );
    return built && (await save(built)) ? built.id : null;
  });
}

/**
 * Replaces everything a calibration produces on an existing photo material (assets, size,
 * tiling, settings, roughness, name). The earlier albedo and normal assets stay in the assets
 * table: assets are content addressed and may be shared, and nothing collects them yet.
 */
export function updatePhotoMaterial(id: Id, input: PhotoMaterialInput): Promise<boolean> {
  return enqueue(async () => {
    if (useMaterials.getState().items[id]?.source.kind !== 'photo') return false;
    const built = await guarded('Could not save the material', () =>
      Promise.resolve(photoMaterial(id, input)),
    );
    return built ? save(built) : false;
  });
}

export const renameMaterial = (id: Id, name: string): Promise<boolean> => {
  const trimmed = name.trim();
  return trimmed ? updateMaterial(id, { name: trimmed }) : Promise.resolve(false);
};

export function removeMaterial(id: Id): Promise<boolean> {
  return enqueue(async () => {
    if (!useMaterials.getState().items[id]) return false;
    const ok = await guarded('Could not delete the material', async () => {
      await deleteMaterial(getDb(), id);
      return true;
    });
    if (!ok) return false;
    useMaterials.setState((s) => {
      const items = { ...s.items };
      delete items[id];
      return { items };
    });
    return true;
  });
}
