import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyProject, type LibraryItem, type Material, type Project } from '@rp/schema';
import { bootstrap, flushSave } from '../app/bootstrap';
import { addPreset, makeLibraryItem, placeLibraryItem } from '../objects/actions';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { putAsset } from './assets';
import { startAutosave } from './autosave';
import { RoomPlannerDb, setDbForTests } from './db';
import { deleteLibraryItem, getLibraryItem, listLibrary, putLibraryItem } from './library';

let db: RoomPlannerDb;
let n = 0;
const store = useProjectStore;

beforeEach(() => {
  db = new RoomPlannerDb(`library-test-${n++}`);
  store.getState().loadProject(createEmptyProject('P'));
});
afterEach(async () => {
  setDbForTests(null);
  db.close();
  await db.delete();
});

const item = (id: string, thumbnailAssetId?: string): LibraryItem => ({
  id,
  name: `Item ${id}`,
  category: 'furniture',
  tags: ['oak'],
  createdAt: 'x',
  dims: { w: 1, d: 1, h: 1 },
  parts: [],
  ...(thumbnailAssetId ? { thumbnailAssetId } : {}),
});

const png = (byte: number) => new Uint8Array([137, 80, 78, 71, byte]).buffer;

describe('deleteLibraryItem', () => {
  it('removes the row and its unused thumbnail in one transaction', async () => {
    const thumb = await putAsset(db, png(1), 'image/png');
    await putLibraryItem(db, item('a', thumb));
    await putLibraryItem(db, item('b'));
    const tx = vi.spyOn(db, 'transaction');
    expect(await deleteLibraryItem(db, 'a')).toBe(true);
    expect(tx).toHaveBeenCalledTimes(1);
    expect(await getLibraryItem(db, 'a')).toBeUndefined();
    expect(await db.assets.get(thumb)).toBeUndefined();
    expect((await listLibrary(db)).map((i) => i.id)).toEqual(['b']);
  });

  it('keeps a thumbnail another item or a material still names', async () => {
    const shared = await putAsset(db, png(2), 'image/png');
    const photo = await putAsset(db, png(3), 'image/png');
    await putLibraryItem(db, item('a', shared));
    await putLibraryItem(db, item('b', shared));
    await putLibraryItem(db, item('c', photo));
    await db.materials.put({
      id: 'm',
      name: 'Photo',
      source: { kind: 'photo', albedoAssetId: photo },
    } as unknown as Material);
    await deleteLibraryItem(db, 'a');
    await deleteLibraryItem(db, 'c');
    expect(await db.assets.get(shared)).toBeDefined();
    expect(await db.assets.get(photo)).toBeDefined();
    await deleteLibraryItem(db, 'b');
    expect(await db.assets.get(shared)).toBeUndefined();
  });

  it('returns false for an unknown item and changes nothing', async () => {
    await putLibraryItem(db, item('a'));
    expect(await deleteLibraryItem(db, 'zzz')).toBe(false);
    expect(await db.library.count()).toBe(1);
  });
});

describe('putLibraryItem', () => {
  it('stores tags and drops the thumbnail an update replaced', async () => {
    const old = await putAsset(db, png(4), 'image/png');
    const next = await putAsset(db, png(5), 'image/png');
    await putLibraryItem(db, item('a', old));
    await putLibraryItem(db, { ...item('a', next), name: 'Renamed', tags: ['oak', 'tall'] });
    expect(await db.assets.get(old)).toBeUndefined();
    expect(await db.assets.get(next)).toBeDefined();
    expect(await getLibraryItem(db, 'a')).toMatchObject({
      name: 'Renamed',
      tags: ['oak', 'tall'],
      thumbnailAssetId: next,
    });
  });

  it('keeps the thumbnail when only the name changes', async () => {
    const thumb = await putAsset(db, png(6), 'image/png');
    await putLibraryItem(db, item('a', thumb));
    await putLibraryItem(db, { ...item('a', thumb), name: 'Other' });
    expect(await db.assets.get(thumb)).toBeDefined();
  });
});

describe('opening a project whose library item was deleted', () => {
  it('detaches the copies and saves without history rows', async () => {
    setDbForTests(db);
    const auto = startAutosave(store, db);
    drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
    drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
    drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
    drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
    const src = addPreset('cabinet', 1000, 1000)!;
    const made = makeLibraryItem(store.getState().project, src, {
      name: 'Cabinet',
      category: 'furniture',
      tags: [],
    })!;
    await putLibraryItem(db, made);
    const linked = placeLibraryItem(made, 2000, 1000, 'linked')!;
    await auto.flush();
    auto.stop();
    const id = store.getState().project.id;
    const rowsBefore = await db.history.count();

    // deleted while the project is closed (for example from another project)
    await deleteLibraryItem(db, made.id);

    store.setState(store.getInitialState(), true);
    await bootstrap();
    expect(store.getState().project.id).toBe(id);
    const o = store.getState().project.objects[linked]!;
    expect('libraryItemId' in o).toBe(false);
    expect(o.linkMode).toBe('detached');
    await flushSave();
    const saved = (await db.projects.get(id))!.doc as Project;
    expect('libraryItemId' in saved.objects[linked]!).toBe(false);
    expect(await db.history.count()).toBe(rowsBefore);
  });
});
