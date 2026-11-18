import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createColorMaterial, createDefaultCalibration } from '@rp/schema';
import { RoomPlannerDb, setDbForTests } from '../persistence/db';
import { listMaterials, putMaterial } from '../persistence/materials';
import { useProjectStore } from './projectStore';
import {
  FALLBACK_MATERIAL_HEX,
  addColorMaterial,
  addPhotoMaterial,
  updatePhotoMaterial,
  type PhotoMaterialInput,
  loadMaterials,
  materialColorHex,
  removeMaterial,
  renameMaterial,
  selectMaterialIds,
  updateMaterial,
  useMaterials,
} from './materialStore';

let db: RoomPlannerDb;
let n = 0;

beforeEach(() => {
  db = new RoomPlannerDb(`material-store-${n++}`);
  setDbForTests(db);
  useMaterials.setState({ items: {}, loaded: false });
});
afterEach(async () => {
  setDbForTests(null);
  db.close();
  await db.delete();
});

describe('materialStore', () => {
  it('loads every stored material at once', async () => {
    await putMaterial(db, createColorMaterial('a', 'A', '#111111'));
    await putMaterial(db, createColorMaterial('b', 'B', '#222222'));
    await loadMaterials();
    expect(Object.keys(useMaterials.getState().items).sort()).toEqual(['a', 'b']);
    expect(useMaterials.getState().loaded).toBe(true);
  });

  it('adds a colour material to state and storage', async () => {
    const id = await addColorMaterial('  Sage ', '#ABCDEF', 0.4);
    expect(id).toBeTruthy();
    const m = useMaterials.getState().items[id!]!;
    expect(m).toMatchObject({
      name: 'Sage',
      roughness: 0.4,
      source: { kind: 'color', hex: '#abcdef' },
    });
    expect(await listMaterials(db)).toEqual([m]);
  });

  it('clamps roughness', async () => {
    const id = (await addColorMaterial('x', '#000000', 5))!;
    expect(useMaterials.getState().items[id]!.roughness).toBe(1);
    await updateMaterial(id, { roughness: -3 });
    expect(useMaterials.getState().items[id]!.roughness).toBe(0);
  });

  it('updates and renames, persisting both', async () => {
    const id = (await addColorMaterial('Old', '#000000', 0.5))!;
    expect(await updateMaterial(id, { source: { kind: 'color', hex: '#ff0000' } })).toBe(true);
    expect(await renameMaterial(id, ' New ')).toBe(true);
    const stored = (await listMaterials(db))[0]!;
    expect(stored).toMatchObject({ name: 'New', source: { hex: '#ff0000' } });
    expect(useMaterials.getState().items[id]).toEqual(stored);
  });

  it('applies overlapping updates on top of each other', async () => {
    const id = (await addColorMaterial('Both', '#000000', 0.9))!;
    await Promise.all([
      updateMaterial(id, { roughness: 0.1 }),
      updateMaterial(id, { source: { kind: 'color', hex: '#ffffff' } }),
    ]);
    expect(useMaterials.getState().items[id]).toMatchObject({
      roughness: 0.1,
      source: { hex: '#ffffff' },
    });
    expect((await listMaterials(db))[0]).toEqual(useMaterials.getState().items[id]);
  });

  it('refuses blank names and unknown ids', async () => {
    const id = (await addColorMaterial('Keep', '#000000', 0.5))!;
    expect(await renameMaterial(id, '   ')).toBe(false);
    expect(await updateMaterial('nope', { name: 'x' })).toBe(false);
    expect(await removeMaterial('nope')).toBe(false);
    expect(useMaterials.getState().items[id]!.name).toBe('Keep');
  });

  it('removes from state and storage', async () => {
    const id = (await addColorMaterial('Gone', '#000000', 0.5))!;
    expect(await removeMaterial(id)).toBe(true);
    expect(useMaterials.getState().items).toEqual({});
    expect(await listMaterials(db)).toEqual([]);
  });

  it('is not part of project history', async () => {
    const before = useProjectStore.getState().history.entries.length;
    const id = (await addColorMaterial('H', '#000000', 0.5))!;
    await renameMaterial(id, 'H2');
    await removeMaterial(id);
    expect(useProjectStore.getState().history.entries.length).toBe(before);
  });

  it('keeps state unchanged and reports when storage fails', async () => {
    db.close();
    const id = await addColorMaterial('Fail', '#000000', 0.5);
    expect(id).toBeNull();
    expect(useMaterials.getState().items).toEqual({});
    expect(useProjectStore.getState().saveStatus).toBe('error');
  });

  it('only changes the touched entity reference', async () => {
    const a = (await addColorMaterial('A', '#000000', 0.5))!;
    const b = (await addColorMaterial('B', '#111111', 0.5))!;
    const before = useMaterials.getState().items[b];
    await renameMaterial(a, 'A2');
    expect(useMaterials.getState().items[b]).toBe(before);
  });

  it('orders ids by name', async () => {
    await addColorMaterial('b', '#000000', 0.5);
    await addColorMaterial('A', '#000000', 0.5);
    const names = selectMaterialIds(useMaterials.getState().items).map(
      (id) => useMaterials.getState().items[id]!.name,
    );
    expect(names).toEqual(['A', 'b']);
  });

  it('materialColorHex falls back for missing and photo materials', () => {
    expect(materialColorHex(undefined)).toBe(FALLBACK_MATERIAL_HEX);
    expect(materialColorHex(createColorMaterial('a', 'A', '#123456'))).toBe('#123456');
  });
});

describe('photo materials', () => {
  const input = (patch: Partial<PhotoMaterialInput> = {}): PhotoMaterialInput => ({
    name: ' Oak tile ',
    originalAssetId: 'orig',
    albedoAssetId: 'albedo',
    normalAssetId: 'normal',
    realSize: { w: 600, h: 600 },
    tiling: 'repeat',
    calibration: createDefaultCalibration(),
    roughness: 0.4,
    ...patch,
  });

  it('adds a photo material with its assets, size and settings', async () => {
    const id = await addPhotoMaterial(input());
    expect(id).not.toBeNull();
    const [stored] = await listMaterials(db);
    expect(stored).toMatchObject({
      id,
      name: 'Oak tile',
      roughness: 0.4,
      source: {
        kind: 'photo',
        originalAssetId: 'orig',
        albedoAssetId: 'albedo',
        normalAssetId: 'normal',
        realSize: { w: 600, h: 600 },
        tiling: 'repeat',
      },
    });
    expect(useMaterials.getState().items[id!]).toEqual(stored);
  });

  it('leaves the normal map out when there is none and rounds the size to whole mm', async () => {
    const id = await addPhotoMaterial(
      input({ normalAssetId: undefined, realSize: { w: 600.4, h: 299.6 }, roughness: 3 }),
    );
    const m = useMaterials.getState().items[id!]!;
    expect(m.roughness).toBe(1);
    expect(m.source).toMatchObject({ realSize: { w: 600, h: 300 } });
    expect('normalAssetId' in m.source).toBe(false);
  });

  it('refuses an invalid material without storing it', async () => {
    expect(await addPhotoMaterial(input({ realSize: { w: 0, h: 600 } }))).toBeNull();
    expect(await listMaterials(db)).toEqual([]);
  });

  it('replaces what a calibration produces on an existing photo material, keeping its id', async () => {
    const id = (await addPhotoMaterial(input()))!;
    const ok = await updatePhotoMaterial(
      id,
      input({ name: 'Oak', albedoAssetId: 'albedo2', normalAssetId: undefined, tiling: 'mirror' }),
    );
    expect(ok).toBe(true);
    const m = useMaterials.getState().items[id]!;
    expect(m.name).toBe('Oak');
    expect(m.source).toMatchObject({ albedoAssetId: 'albedo2', tiling: 'mirror' });
    expect('normalAssetId' in m.source).toBe(false);
    expect(await listMaterials(db)).toHaveLength(1);
  });

  it('does not update a colour material or a missing one', async () => {
    const colour = (await addColorMaterial('Paint', '#ffffff', 0.5))!;
    expect(await updatePhotoMaterial(colour, input())).toBe(false);
    expect(await updatePhotoMaterial('nope', input())).toBe(false);
  });

  it('keeps the photo fallback colour grey', async () => {
    const id = (await addPhotoMaterial(input()))!;
    expect(materialColorHex(useMaterials.getState().items[id])).toBe(FALLBACK_MATERIAL_HEX);
  });
});
