import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomPlannerDb, setDbForTests } from '../persistence/db';

vi.mock('./photoImport', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  preparePhoto: vi.fn(),
}));
import { PhotoError, preparePhoto } from './photoImport';
import { uploadPhoto } from './uploadPhoto';

let db: RoomPlannerDb;
let n = 0;
beforeEach(() => {
  db = new RoomPlannerDb(`upload-photo-${n++}`);
  setDbForTests(db);
});
afterEach(async () => {
  setDbForTests(null);
  db.close();
  await db.delete();
});

const prepared = (text: string) => ({
  bytes: new TextEncoder().encode(text).buffer,
  mime: 'image/png',
  width: 10,
  height: 10,
});

describe('uploadPhoto', () => {
  it('stores the photo once, content addressed, and suggests the file name', async () => {
    vi.mocked(preparePhoto).mockResolvedValue(prepared('same bytes'));
    const a = await uploadPhoto(new File(['x'], 'Oak floor.v2.png'));
    const b = await uploadPhoto(new File(['x'], 'copy.png'));
    expect(a).toMatchObject({ ok: true, name: 'Oak floor.v2' });
    expect(a.ok && b.ok && a.originalAssetId === b.originalAssetId).toBe(true);
    expect(await db.assets.count()).toBe(1);
  });

  it('passes a friendly message through', async () => {
    vi.mocked(preparePhoto).mockRejectedValue(new PhotoError('not a photo'));
    expect(await uploadPhoto(new File(['x'], 'a.txt'))).toEqual({
      ok: false,
      error: 'not a photo',
    });
  });

  it('words an unexpected failure plainly', async () => {
    vi.mocked(preparePhoto).mockRejectedValue(new Error('boom'));
    const r = await uploadPhoto(new File(['x'], 'a.png'));
    expect(r).toEqual({ ok: false, error: '“a.png” could not be opened as a photo.' });
  });

  it('reports a storage failure', async () => {
    vi.mocked(preparePhoto).mockResolvedValue(prepared('data'));
    vi.spyOn(db.assets, 'bulkPut').mockRejectedValue(new Error('quota'));
    const r = await uploadPhoto(new File(['x'], 'a.png'));
    expect(r.ok).toBe(false);
  });

  it('names a file with no usable name', async () => {
    vi.mocked(preparePhoto).mockResolvedValue(prepared('zzz'));
    const r = await uploadPhoto(new File(['x'], '.png'));
    expect(r).toMatchObject({ ok: true, name: 'New material' });
  });
});
