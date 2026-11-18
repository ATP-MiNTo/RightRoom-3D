import { materialSchema, type Material } from '@rp/schema';
import type { RoomPlannerDb } from './db';

/**
 * All stored materials in one read. Rows that fail validation are skipped and left in place, so
 * one damaged row never hides the rest of the library or gets overwritten.
 */
export async function listMaterials(db: RoomPlannerDb): Promise<Material[]> {
  const rows = await db.materials.toArray();
  const valid: Material[] = [];
  for (const row of rows) {
    const parsed = materialSchema.safeParse(row);
    if (parsed.success) valid.push(parsed.data);
  }
  return valid;
}

export async function putMaterial(db: RoomPlannerDb, material: Material): Promise<void> {
  await db.materials.put(material);
}

/** Writes several materials in one transaction. */
export async function putMaterials(db: RoomPlannerDb, materials: Material[]): Promise<void> {
  if (materials.length) await db.materials.bulkPut(materials);
}

/** Removes materials by id in one transaction. */
export async function deleteMaterial(db: RoomPlannerDb, ...ids: string[]): Promise<void> {
  if (ids.length) await db.materials.bulkDelete(ids);
}
