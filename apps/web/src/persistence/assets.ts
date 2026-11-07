import type { RoomPlannerDb } from './db';

/** Decoded asset bytes held in memory so scene components never touch IndexedDB. */
const memory = new Map<string, ArrayBuffer>();

export const cachedAsset = (hash: string): ArrayBuffer | undefined => memory.get(hash);
export const cacheAsset = (hash: string, data: ArrayBuffer): void => void memory.set(hash, data);

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Content-addressed: identical bytes are stored once. Returns the hash used as asset id. */
export async function putAsset(
  db: RoomPlannerDb,
  data: ArrayBuffer,
  mime: string,
): Promise<string> {
  const hash = await sha256Hex(data);
  cacheAsset(hash, data);
  const exists = await db.assets.get(hash);
  if (!exists) await db.assets.put({ hash, mime, bytes: data.byteLength, data });
  return hash;
}

/** One bulkGet for every hash a project needs. */
export async function loadAssets(db: RoomPlannerDb, hashes: readonly string[]): Promise<void> {
  const missing = hashes.filter((h) => !memory.has(h));
  if (missing.length === 0) return;
  const rows = await db.assets.bulkGet(missing);
  for (const row of rows) if (row) memory.set(row.hash, row.data);
}
