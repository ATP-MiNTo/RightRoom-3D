import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const drawImage = vi.fn();
vi.mock('./imageCodec', () => ({
  MAX_PHOTO_SIDE: 4096,
  makeCanvas: vi.fn((width: number, height: number) => ({ width, height })),
  contextOf: vi.fn(() => ({ drawImage, imageSmoothingQuality: 'low' })),
  canvasToBlob: vi.fn(async (_c: unknown, type: string) => new Blob(['scaled'], { type })),
}));
const heic2any = vi.fn();
vi.mock('heic2any', () => ({ default: heic2any }));

import { PhotoError, preparePhoto } from './photoImport';
import { makeCanvas } from './imageCodec';

const bitmap = (width: number, height: number) => ({ width, height, close: vi.fn() });
let decoded: ReturnType<typeof bitmap>;

beforeEach(() => {
  decoded = bitmap(800, 600);
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => decoded),
  );
  heic2any.mockReset();
  drawImage.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

const file = (name: string, type: string, body = 'bytes') => new File([body], name, { type });

describe('preparePhoto', () => {
  it('stores a photo that fits as it came', async () => {
    const photo = await preparePhoto(file('tile.jpg', 'image/jpeg', 'abc'));
    expect(photo).toMatchObject({ mime: 'image/jpeg', width: 800, height: 600 });
    expect(new TextDecoder().decode(photo.bytes)).toBe('abc');
    expect(decoded.close).toHaveBeenCalledOnce();
    expect(heic2any).not.toHaveBeenCalled();
  });

  it.each([
    ['a.png', 'image/png'],
    ['b.webp', 'image/webp'],
    ['c.JPEG', ''],
  ])('accepts %s', async (name, type) => {
    await expect(preparePhoto(file(name, type))).resolves.toMatchObject({ width: 800 });
  });

  it('scales a photo down to 4096 px on the long side and re-encodes it', async () => {
    decoded = bitmap(8000, 6000);
    const photo = await preparePhoto(file('big.jpg', 'image/jpeg'));
    expect(photo).toMatchObject({ width: 4096, height: 3072, mime: 'image/webp' });
    expect(vi.mocked(makeCanvas)).toHaveBeenCalledWith(4096, 3072);
    expect(drawImage).toHaveBeenCalledWith(decoded, 0, 0, 4096, 3072);
    expect(decoded.close).toHaveBeenCalledOnce();
  });

  it('keeps a photo of exactly 4096 px as it is', async () => {
    decoded = bitmap(4096, 100);
    expect(await preparePhoto(file('wide.png', 'image/png'))).toMatchObject({ width: 4096 });
    expect(drawImage).not.toHaveBeenCalled();
  });

  it('converts HEIC with the lazily loaded decoder', async () => {
    heic2any.mockResolvedValue(new Blob(['jpeg'], { type: 'image/jpeg' }));
    const photo = await preparePhoto(file('IMG_1.HEIC', ''));
    expect(heic2any).toHaveBeenCalledWith(expect.objectContaining({ toType: 'image/jpeg' }));
    expect(photo.mime).toBe('image/jpeg');
    expect(new TextDecoder().decode(photo.bytes)).toBe('jpeg');
  });

  it('takes the first image of a multi-image HEIC', async () => {
    heic2any.mockResolvedValue([new Blob(['one'], { type: 'image/jpeg' }), new Blob(['two'])]);
    const photo = await preparePhoto(file('burst.heif', 'image/heif'));
    expect(new TextDecoder().decode(photo.bytes)).toBe('one');
  });

  it('explains a HEIC file that cannot be converted', async () => {
    heic2any.mockRejectedValue(new Error('ERR_LIBHEIF'));
    await expect(preparePhoto(file('x.heic', 'image/heic'))).rejects.toThrow(/HEIC/);
  });

  it('rejects a file type it does not know', async () => {
    await expect(preparePhoto(file('notes.txt', 'text/plain'))).rejects.toThrow(PhotoError);
    await expect(preparePhoto(file('notes.txt', 'text/plain'))).rejects.toThrow(
      'JPG, PNG, WebP or HEIC',
    );
  });

  it('rejects an image the browser cannot decode', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('bad')));
    await expect(preparePhoto(file('broken.jpg', 'image/jpeg'))).rejects.toThrow(
      /could not be read/,
    );
  });

  it('reports a failure while scaling and still closes the bitmap', async () => {
    decoded = bitmap(9000, 100);
    vi.mocked(makeCanvas).mockImplementationOnce(() => {
      throw new Error('no canvas');
    });
    await expect(preparePhoto(file('big.png', 'image/png'))).rejects.toThrow(
      /could not be prepared/,
    );
    expect(decoded.close).toHaveBeenCalledOnce();
  });
});
