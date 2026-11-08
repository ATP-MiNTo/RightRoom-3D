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

/**
 * `putAsset` for several blobs in one read-write transaction: a keys-only existence check (stored
 * blobs are not loaded) and one `bulkPut`. Returns the hashes in input order.
 * Identical bytes (also within the batch) are stored once.
 */
export async function putAssets(
  db: RoomPlannerDb,
  items: readonly { data: ArrayBuffer; mime: string }[],
): Promise<string[]> {
  const hashes = await Promise.all(items.map((i) => sha256Hex(i.data)));
  const unique = [...new Set(hashes)];
  for (let i = 0; i < items.length; i++) cacheAsset(hashes[i]!, items[i]!.data);
  const rows = new Map<string, { hash: string; mime: string; bytes: number; data: ArrayBuffer }>();
  await db.transaction('rw', db.assets, async () => {
    const have = new Set<string>(
      (await db.assets.where(':id').anyOf(unique).primaryKeys()) as string[],
    );
    items.forEach((item, i) => {
      const hash = hashes[i]!;
      if (!have.has(hash) && !rows.has(hash))
        rows.set(hash, { hash, mime: item.mime, bytes: item.data.byteLength, data: item.data });
    });
    if (rows.size) await db.assets.bulkPut([...rows.values()]);
  });
  return hashes;
}

/** One bulkGet for every hash a project needs. */
export async function loadAssets(db: RoomPlannerDb, hashes: readonly string[]): Promise<void> {
  const missing = hashes.filter((h) => !memory.has(h));
  if (missing.length === 0) return;
  const rows = await db.assets.bulkGet(missing);
  for (const row of rows) if (row) memory.set(row.hash, row.data);
}
