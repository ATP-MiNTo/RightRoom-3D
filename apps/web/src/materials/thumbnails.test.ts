import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { createColorMaterial, createDefaultCalibration, type Material } from '@rp/schema';
import { putAssets } from '../persistence/assets';
import { RoomPlannerDb, setDbForTests } from '../persistence/db';
import { thumbnailOf, useSwatchBackground, useThumbnail } from './thumbnails';

let db: RoomPlannerDb;
let n = 0;
let seed = 0;
beforeEach(() => {
  db = new RoomPlannerDb(`thumbs-${n++}`);
  setDbForTests(db);
  seed++;
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ close: vi.fn() })),
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,AAA');
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setDbForTests(null);
  db.close();
  await db.delete();
});

const store = async (count: number) =>
  putAssets(
    db,
    Array.from({ length: count }, (_, i) => ({
      data: new Uint8Array([9, seed, i, 4]).buffer,
      mime: 'image/webp',
    })),
  );

const photo = (albedo: string): Material => ({
  id: 'p',
  name: 'P',
  roughness: 0.5,
  source: {
    kind: 'photo',
    originalAssetId: 'o',
    albedoAssetId: albedo,
    realSize: { w: 600, h: 600 },
    tiling: 'repeat',
    calibration: createDefaultCalibration(),
  },
});

describe('thumbnails', () => {
  it('makes one small data URL per asset, decoded straight to the small size', async () => {
    const [a] = await store(1);
    const url = await thumbnailOf(a!);
    expect(url).toBe('data:image/jpeg;base64,AAA');
    expect(vi.mocked(createImageBitmap)).toHaveBeenCalledWith(
      expect.any(Blob),
      expect.objectContaining({ resizeWidth: 48, resizeHeight: 48 }),
    );
    await thumbnailOf(a!);
    expect(vi.mocked(createImageBitmap)).toHaveBeenCalledTimes(1);
  });

  it('reads the assets of thumbnails asked for together in one batch', async () => {
    const [a, b, c] = await store(3);
    const spy = vi.spyOn(db.assets, 'bulkGet');
    await Promise.all([thumbnailOf(a!), thumbnailOf(b!), thumbnailOf(c!)]);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it('gives null when the asset is missing or cannot be decoded', async () => {
    expect(await thumbnailOf('missing-asset')).toBeNull();
    const [a] = await store(1);
    vi.mocked(createImageBitmap).mockRejectedValueOnce(new Error('bad'));
    expect(await thumbnailOf(a!)).toBeNull();
  });

  it('uses the thumbnail as a swatch once it is ready, and the colour before', async () => {
    const [a] = await store(1);
    const { result } = renderHook(() => useSwatchBackground(photo(a!)));
    expect(result.current).toBe('#cccccc');
    await waitFor(() => expect(result.current).toContain('url(data:image/jpeg'));
  });

  it('uses the fill colour for colour materials and nothing without a material', () => {
    const { result } = renderHook(() =>
      useSwatchBackground(createColorMaterial('c', 'C', '#112233')),
    );
    expect(result.current).toBe('#112233');
    expect(renderHook(() => useSwatchBackground(undefined)).result.current).toBeNull();
    expect(renderHook(() => useThumbnail(undefined)).result.current).toBeNull();
  });
});
