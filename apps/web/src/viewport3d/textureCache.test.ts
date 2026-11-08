import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type MeshStandardMaterial,
  RepeatWrapping,
  MirroredRepeatWrapping,
  SRGBColorSpace,
} from 'three';
import { polygonMesh } from '@rp/geometry';
import { createColorMaterial, createDefaultCalibration, type Material } from '@rp/schema';
import { putAssets } from '../persistence/assets';
import { RoomPlannerDb, setDbForTests } from '../persistence/db';
import { useMaterials } from '../store/materialStore';
import { createSurfaces, materialGroupsInfo, syncGroups } from './LevelGeometry';
import { textureCache } from './textureCache';

let db: RoomPlannerDb;
let n = 0;
let seed = 0;
const bitmaps: { close: ReturnType<typeof vi.fn> }[] = [];

beforeEach(() => {
  db = new RoomPlannerDb(`texture-cache-${n++}`);
  setDbForTests(db);
  useMaterials.setState({ items: {}, loaded: true });
  bitmaps.length = 0;
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => {
      const b = { width: 4, height: 4, close: vi.fn() };
      bitmaps.push(b);
      return b;
    }),
  );
});
afterEach(async () => {
  textureCache.clear();
  vi.unstubAllGlobals();
  setDbForTests(null);
  db.close();
  await db.delete();
});

/** Stores two distinct assets and returns their hashes. */
async function store(count = 2): Promise<string[]> {
  seed++;
  return putAssets(
    db,
    Array.from({ length: count }, (_, i) => ({
      data: new Uint8Array([seed, i, 7]).buffer,
      mime: 'image/webp',
    })),
  );
}

function photo(
  id: string,
  albedo: string,
  normal: string | undefined,
  over: Partial<Extract<Material['source'], { kind: 'photo' }>> = {},
): Material {
  return {
    id,
    name: id,
    roughness: 0.5,
    source: {
      kind: 'photo',
      originalAssetId: 'orig',
      albedoAssetId: albedo,
      ...(normal ? { normalAssetId: normal } : {}),
      realSize: { w: 600, h: 300 },
      tiling: 'repeat',
      calibration: createDefaultCalibration(),
      ...over,
    },
  };
}

const arrived = () =>
  new Promise<void>((resolve) => {
    const off = textureCache.subscribe(() => {
      off();
      resolve();
    });
  });

describe('textureCache', () => {
  it('has no textures for colour materials or undefined', () => {
    expect(textureCache.get(undefined)).toBeNull();
    expect(textureCache.get(createColorMaterial('c', 'C', '#ffffff'))).toBeNull();
  });

  it('loads albedo and normal, sets the colour space, wrap and a repeat from the real size', async () => {
    const [a, nrm] = await store();
    const m = photo('p', a!, nrm);
    useMaterials.getState().set([m]);
    const ready = arrived();
    expect(textureCache.get(m)).toBeNull();
    await ready;
    const t = textureCache.get(m)!;
    expect(t.map.colorSpace).toBe(SRGBColorSpace);
    expect(t.normalMap!.colorSpace).not.toBe(SRGBColorSpace);
    expect(t.map.wrapS).toBe(RepeatWrapping);
    expect(t.map.anisotropy).toBeGreaterThan(1);
    expect(t.map.generateMipmaps).toBe(true);
    expect(t.map.repeat.x).toBeCloseTo(1000 / 600, 12);
    expect(t.map.repeat.y).toBeCloseTo(1000 / 300, 12);
    expect(t.normalMap!.repeat.x).toBeCloseTo(1000 / 600, 12);
    expect(vi.mocked(createImageBitmap)).toHaveBeenCalledWith(expect.any(Blob), {
      imageOrientation: 'flipY',
    });
  });

  it('reads the assets of every requested material in one batch', async () => {
    // rows written straight to the table, so nothing is in the in-memory cache yet
    const hashes = ['h1', 'h2', 'h3'].map((h) => `${h}-${++seed}`);
    await db.assets.bulkPut(
      hashes.map((hash) => ({
        hash,
        mime: 'image/webp',
        bytes: 3,
        data: new Uint8Array([1, 2, 3]).buffer,
      })),
    );
    const [a, b, c] = hashes;
    const ms = [photo('p1', a!, undefined), photo('p2', b!, c)];
    useMaterials.getState().set(ms);
    const spy = vi.spyOn(db.assets, 'bulkGet');
    const ready = arrived();
    textureCache.get(ms[0]);
    textureCache.get(ms[1]);
    await ready;
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0]).toEqual([a, b, c]);
    expect(textureCache.get(ms[0])).not.toBeNull();
    expect(textureCache.get(ms[1])!.normalMap).not.toBeNull();
  });

  it('draws flat while loading and when an asset is missing', async () => {
    const m = photo('gone', 'a'.repeat(64), undefined);
    useMaterials.getState().set([m]);
    const ready = arrived();
    expect(textureCache.get(m)).toBeNull();
    await ready;
    expect(textureCache.get(m)).toBeNull();
  });

  it('disposes the textures of a deleted material', async () => {
    const [a] = await store();
    const m = photo('p', a!, undefined);
    useMaterials.getState().set([m]);
    const ready = arrived();
    textureCache.get(m);
    await ready;
    const t = textureCache.get(m)!;
    const dispose = vi.spyOn(t.map, 'dispose');
    useMaterials.getState().set([]);
    expect(dispose).toHaveBeenCalledOnce();
    expect(bitmaps[0]!.close).toHaveBeenCalled();
  });

  it('builds new textures when the photo or tiling changes, and disposes the old ones', async () => {
    const [a, b] = await store();
    const m = photo('p', a!, undefined);
    useMaterials.getState().set([m]);
    let ready = arrived();
    textureCache.get(m);
    await ready;
    const first = textureCache.get(m)!;
    const dispose = vi.spyOn(first.map, 'dispose');
    const mirrored = photo('p', a!, undefined, { tiling: 'mirror' });
    useMaterials.getState().set([mirrored]);
    expect(dispose).toHaveBeenCalledOnce();
    ready = arrived();
    expect(textureCache.get(mirrored)).toBeNull();
    await ready;
    const second = textureCache.get(mirrored)!;
    expect(second.map).not.toBe(first.map);
    expect(second.map.wrapS).toBe(MirroredRepeatWrapping);
    // a new albedo is a new signature too
    const other = photo('p', b!, undefined, { tiling: 'mirror' });
    useMaterials.getState().set([other]);
    ready = arrived();
    textureCache.get(other);
    await ready;
    expect(textureCache.get(other)!.map).not.toBe(second.map);
  });

  it('keeps textures when an unrelated field changes', async () => {
    const [a] = await store();
    const m = photo('p', a!, undefined);
    useMaterials.getState().set([m]);
    const ready = arrived();
    textureCache.get(m);
    await ready;
    const t = textureCache.get(m)!;
    useMaterials.getState().set([{ ...m, name: 'renamed', roughness: 0.1 }]);
    expect(textureCache.get({ ...m, name: 'renamed' })!.map).toBe(t.map);
  });

  it('does not keep textures that finish loading after the material was removed', async () => {
    const [a] = await store();
    const m = photo('p', a!, undefined);
    useMaterials.getState().set([m]);
    textureCache.get(m);
    useMaterials.getState().set([]);
    await new Promise((r) => setTimeout(r, 30));
    expect(textureCache.get(m)).toBeNull();
    textureCache.clear();
    await new Promise((r) => setTimeout(r, 30));
  });
});

describe('photo materials in the level groups', () => {
  it('applies the textures with the repeat of the real size, and reverts to flat when removed', async () => {
    const [a, nrm] = await store();
    const m = photo('tile', a!, nrm, { realSize: { w: 600, h: 600 } });
    useMaterials.getState().set([m]);
    const s = createSurfaces();
    syncGroups(s, 'floor', {
      tile: polygonMesh(
        [
          { x: 0, y: 0 },
          { x: 0, y: 1000 },
          { x: 3600, y: 1000 },
          { x: 3600, y: 0 },
        ],
        0,
        'up',
      ),
    });
    const mat = s.groups.floor.get('tile')!.material as MeshStandardMaterial;
    expect(mat.map).toBeNull();
    expect(`#${mat.color.getHexString()}`).toBe('#cccccc');
    await arrived();
    // what LevelGeometry does when the cache announces new textures
    const { restyleGroups } = await import('./LevelGeometry');
    restyleGroups(s);
    expect(mat.map).not.toBeNull();
    expect(mat.normalMap).not.toBeNull();
    expect(`#${mat.color.getHexString()}`).toBe('#ffffff');
    // a 60 cm tile on a 3.6 m floor: UVs are metres, so the repeat is 1000/600 per metre
    expect(3.6 * mat.map!.repeat.x).toBeCloseTo(6, 9);
    useMaterials.getState().set([]);
    restyleGroups(s);
    expect(mat.map).toBeNull();
  });

  it('reports the repeat of every group for the e2e hook shape', () => {
    expect(materialGroupsInfo()).toEqual([]);
  });
});
