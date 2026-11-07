import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Mesh, Object3D } from 'three';
import { cachedAsset } from '../persistence/assets';
import { RoomPlannerDb, setDbForTests } from '../persistence/db';

// The real loader needs a full GLB; a stand-in is enough to test when bytes are fetched.
vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    parseAsync(): Promise<{ scene: Object3D }> {
      const scene = new Object3D();
      scene.add(new Mesh());
      return Promise.resolve({ scene });
    }
  },
}));

const { parseGlb } = await import('./glbParse');

let db: RoomPlannerDb;
let n = 0;
beforeEach(() => {
  db = new RoomPlannerDb(`glb-parse-${n++}`);
  setDbForTests(db);
});
afterEach(async () => {
  setDbForTests(null);
  db.close();
  await db.delete();
});

const row = (hash: string, bytes: number) => ({
  hash,
  mime: 'model/gltf-binary',
  bytes,
  data: new Uint8Array(bytes).buffer,
});

describe('parseGlb', () => {
  it('loads an asset that is only in the database, as when a library model is placed in another project', async () => {
    const hash = 'only-in-db';
    await db.assets.put(row(hash, 8));
    expect(cachedAsset(hash)).toBeUndefined();
    const model = await parseGlb(hash);
    expect(model.scene).toBeInstanceOf(Object3D);
    expect(cachedAsset(hash)).toBeDefined();
  });

  it('retries on the next call after a failure once the asset exists', async () => {
    const hash = 'arrives-later';
    await expect(parseGlb(hash)).rejects.toThrow(/not loaded/);
    await db.assets.put(row(hash, 8));
    const model = await parseGlb(hash);
    expect(model.scene).toBeInstanceOf(Object3D);
  });

  it('shares one parse between concurrent callers', async () => {
    const hash = 'shared';
    await db.assets.put(row(hash, 8));
    const [a, b] = await Promise.all([parseGlb(hash), parseGlb(hash)]);
    expect(a).toBe(b);
  });
});
