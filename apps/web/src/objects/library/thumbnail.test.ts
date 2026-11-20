import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibraryItem, PartTemplate } from '@rp/schema';
import * as assets from '../../persistence/assets';
import { RoomPlannerDb, setDbForTests } from '../../persistence/db';
import {
  drawThumbnail,
  libraryThumbnailUrl,
  renderThumbnail,
  resetLibraryThumbnails,
  THUMB_PX,
  withThumbnail,
  type ThumbContext,
} from './thumbnail';

const rule = { mode: 'stretch', anchor: 'center' } as const;
const part = (name: string, shape: PartTemplate['shape'], y: number): PartTemplate => ({
  name,
  shape,
  position: { x: 0, y, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  resize: { x: rule, y: rule, z: rule },
});
const parts: PartTemplate[] = [
  part('Top', { kind: 'box', size: { x: 800, y: 20, z: 600 } }, 710),
  part('Leg', { kind: 'cylinder', radius: 25, height: 700 }, 350),
];

/** A 2D context that records what is drawn. */
function recorder() {
  const calls: string[] = [];
  const fills: string[] = [];
  const ctx: ThumbContext = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    beginPath: () => calls.push('begin'),
    closePath: () => calls.push('close'),
    moveTo: (x, y) => calls.push(`move ${x} ${y}`),
    lineTo: (x, y) => calls.push(`line ${x} ${y}`),
    arc: (x, y, r) => calls.push(`arc ${x} ${y} ${r}`),
    fill: () => fills.push(ctx.fillStyle as string),
    stroke: () => calls.push('stroke'),
  };
  return { ctx, calls, fills };
}

let db: RoomPlannerDb;
let n = 0;
beforeEach(() => {
  db = new RoomPlannerDb(`thumb-test-${n++}`);
  setDbForTests(db);
  resetLibraryThumbnails();
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setDbForTests(null);
  db.close();
  await db.delete();
});

describe('drawThumbnail', () => {
  it('draws every footprint, lowest top first, fitted into the square', () => {
    const { ctx, calls, fills } = recorder();
    expect(drawThumbnail(ctx, parts, () => '#808080')).toBe(true);
    // the leg (lower top) is drawn first, as a circle, then the top as a rectangle
    expect(calls[1]).toMatch(/^arc /);
    expect(calls.filter((c) => c.startsWith('line'))).toHaveLength(3);
    const xs = calls.filter((c) => /^(move|line) /.test(c)).map((c) => Number(c.split(' ')[1]));
    expect(Math.min(...xs)).toBeCloseTo(6, 6);
    expect(Math.max(...xs)).toBeCloseTo(THUMB_PX - 6, 6);
    // the lower part is darker
    expect(fills).toHaveLength(2);
    expect(parseInt(fills[1]!.slice(1, 3), 16)).toBeGreaterThan(
      parseInt(fills[0]!.slice(1, 3), 16),
    );
  });

  it('draws nothing for an item without parts', () => {
    expect(drawThumbnail(recorder().ctx, [], () => '#000000')).toBe(false);
  });
});

describe('renderThumbnail', () => {
  it('gives null where there is no OffscreenCanvas, and the item keeps no thumbnail', async () => {
    vi.stubGlobal('OffscreenCanvas', undefined);
    expect(await renderThumbnail(parts)).toBeNull();
    const item: LibraryItem = {
      id: 'i',
      name: 'I',
      category: 'f',
      tags: [],
      createdAt: 'x',
      dims: { w: 1, d: 1, h: 1 },
      parts,
      thumbnailAssetId: 'stale',
    };
    expect('thumbnailAssetId' in (await withThumbnail(item))).toBe(false);
  });

  it('encodes a PNG on an OffscreenCanvas and stores it as an asset', async () => {
    const { ctx } = recorder();
    class FakeCanvas {
      constructor(
        public width: number,
        public height: number,
      ) {}
      getContext() {
        return ctx;
      }
      convertToBlob(opts: { type: string }) {
        expect(opts.type).toBe('image/png');
        return Promise.resolve(new Blob([new Uint8Array([137, 80, 78, 71])]));
      }
    }
    vi.stubGlobal('OffscreenCanvas', FakeCanvas);
    const bytes = await renderThumbnail(parts);
    expect(bytes?.byteLength).toBe(4);
    const item: LibraryItem = {
      id: 'i',
      name: 'I',
      category: 'f',
      tags: [],
      createdAt: 'x',
      dims: { w: 1, d: 1, h: 1 },
      parts,
    };
    const stored = await withThumbnail(item);
    expect(stored.thumbnailAssetId).toMatch(/^[0-9a-f]{64}$/);
    expect((await db.assets.get(stored.thumbnailAssetId!))?.mime).toBe('image/png');
  });
});

describe('libraryThumbnailUrl', () => {
  it('reads every thumbnail asked for in one tick with one batch, and caches the URL', async () => {
    const a = await assets.putAsset(db, new Uint8Array([1]).buffer, 'image/png');
    const b = await assets.putAsset(db, new Uint8Array([2]).buffer, 'image/png');
    const make = vi.fn((blob: Blob) => `blob:${blob.size}`);
    Object.defineProperty(URL, 'createObjectURL', { value: make, configurable: true });
    const load = vi.spyOn(assets, 'loadAssets');
    const [ua, ub] = await Promise.all([libraryThumbnailUrl(a), libraryThumbnailUrl(b)]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(load.mock.calls[0]![1]).toEqual([a, b]);
    expect(ua).toBe('blob:1');
    expect(ub).toBe('blob:1');
    await libraryThumbnailUrl(a);
    expect(load).toHaveBeenCalledTimes(1);
    expect(make).toHaveBeenCalledTimes(2);
    Reflect.deleteProperty(URL, 'createObjectURL');
  });

  it('gives null for a missing asset', async () => {
    expect(await libraryThumbnailUrl('nope')).toBeNull();
  });
});
