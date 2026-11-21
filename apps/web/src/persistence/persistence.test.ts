import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyProject, type Project } from '@rp/schema';
import { bootstrap, flushSave, isBootstrapDone, switchProject } from '../app/bootstrap';
import { addPreset, makeLibraryItem, partsOf, placeLibraryItem } from '../objects/actions';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { cacheAsset, cachedAsset, loadAssets, putAsset, putAssets, sha256Hex } from './assets';
import { FIRST_SAVE_KEY, startAutosave } from './autosave';
import { RoomPlannerDb, setDbForTests } from './db';
import { putLibraryItem, listLibrary, getLibraryItem } from './library';
import { openProject } from './load';
import {
  backupDates,
  createProject,
  deleteProject,
  lastProjectId,
  listProjects,
  renameProject,
  setLastProject,
} from './projects';
import { guarded } from './storage';

let db: RoomPlannerDb;
let n = 0;
const store = useProjectStore;

beforeEach(() => {
  db = new RoomPlannerDb(`test-${n++}`);
  store.getState().loadProject(createEmptyProject('P'));
});
afterEach(async () => {
  vi.useRealTimers();
  db.close();
  await db.delete();
});

describe('autosave', () => {
  it('writes the project and history within 500 ms of the last change', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const auto = startAutosave(store, db);
    drawWall({ x: 0, y: 0 }, { x: 1000, y: 0 }, 100);
    drawWall({ x: 0, y: 0 }, { x: 0, y: 1000 }, 100);
    await vi.advanceTimersByTimeAsync(499);
    expect(await db.projects.count()).toBe(0);
    await vi.advanceTimersByTimeAsync(2);
    await auto.flush();
    expect(await db.projects.count()).toBe(1);
    expect(await db.history.count()).toBe(2);
    expect(store.getState().saveStatus).toBe('saved');
    auto.stop();
  });

  it('records the first save time once, in the save transaction, and keeps it', async () => {
    expect(await backupDates(db)).toEqual({ lastExportAt: null, firstSaveAt: null });
    const auto = startAutosave(store, db);
    drawWall({ x: 0, y: 0 }, { x: 1000, y: 0 }, 100);
    await auto.flush();
    const first = (await backupDates(db)).firstSaveAt;
    expect(first).toMatch(/^\d{4}-\d\d-\d\dT/);
    drawWall({ x: 0, y: 0 }, { x: 0, y: 1000 }, 100);
    await auto.flush();
    auto.stop();
    // a new page load (a fresh autosave) does not move it either
    const again = startAutosave(store, db);
    drawWall({ x: 1000, y: 0 }, { x: 1000, y: 1000 }, 100);
    await again.flush();
    again.stop();
    expect((await backupDates(db)).firstSaveAt).toBe(first);
    expect(await db.meta.get(FIRST_SAVE_KEY)).toEqual({ key: FIRST_SAVE_KEY, value: first });
  });

  it('keeps an older first save time written by an earlier session', async () => {
    await db.meta.put({ key: FIRST_SAVE_KEY, value: '2026-01-01T00:00:00.000Z' });
    await db.meta.put({ key: 'lastExportAt', value: '2026-02-01T00:00:00.000Z' });
    const auto = startAutosave(store, db);
    drawWall({ x: 0, y: 0 }, { x: 1000, y: 0 }, 100);
    await auto.flush();
    auto.stop();
    expect(await backupDates(db)).toEqual({
      lastExportAt: '2026-02-01T00:00:00.000Z',
      firstSaveAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('does not record a first save when the save fails', async () => {
    const auto = startAutosave(store, db);
    vi.spyOn(db.projects, 'put').mockRejectedValueOnce(new Error('full'));
    drawWall({ x: 0, y: 0 }, { x: 1000, y: 0 }, 100);
    await auto.flush();
    expect(store.getState().saveStatus).toBe('error');
    expect((await backupDates(db)).firstSaveAt).toBeNull();
    await auto.flush();
    expect((await backupDates(db)).firstSaveAt).not.toBeNull();
    auto.stop();
  });

  it('survives a reload with its undo history and cursor', async () => {
    const auto = startAutosave(store, db);
    drawWall({ x: 0, y: 0 }, { x: 1000, y: 0 }, 100);
    drawWall({ x: 0, y: 0 }, { x: 0, y: 1000 }, 100);
    store.getState().undo();
    await auto.flush();
    const id = store.getState().project.id;
    const opened = await openProject(db, id);
    store.getState().loadProject(opened.project, opened.entries, opened.cursor);
    expect(Object.keys(store.getState().project.walls)).toHaveLength(1);
    expect(store.getState().history.cursor).toBe(1);
    expect(store.getState().undo()).toBe(true);
    expect(Object.keys(store.getState().project.walls)).toHaveLength(0);
    expect(store.getState().redo()).toBe(true);
    expect(store.getState().redo()).toBe(true);
    expect(Object.keys(store.getState().project.walls)).toHaveLength(2);
    expect(await lastProjectId(db)).toBe(id);
    auto.stop();
  });

  it('deletes the redo branch rows after a commit that follows an undo', async () => {
    const auto = startAutosave(store, db);
    drawWall({ x: 0, y: 0 }, { x: 1000, y: 0 }, 100);
    drawWall({ x: 0, y: 0 }, { x: 0, y: 1000 }, 100);
    await auto.flush();
    store.getState().undo();
    drawWall({ x: 0, y: 0 }, { x: 0, y: 2000 }, 100);
    await auto.flush();
    const rows = await db.history.toArray();
    expect(rows.map((r) => r.seq)).toEqual([1, 2]);
    expect(rows[1]!.patches.length).toBeGreaterThan(0);
    auto.stop();
  });

  it('stores only the current branch after repeated undo and commit between flushes', async () => {
    const auto = startAutosave(store, db);
    const rename = (name: string) => store.getState().commit(name, (d) => void (d.name = name));
    rename('one');
    rename('two');
    await auto.flush();
    rename('three');
    store.getState().undo();
    store.getState().undo();
    rename('four');
    rename('five');
    store.getState().undo();
    store.getState().undo();
    rename('six');
    await auto.flush();
    const rows = await db.history.toArray();
    expect(rows.map((r) => [r.seq, r.label])).toEqual([
      [1, 'one'],
      [2, 'six'],
    ]);
    auto.stop();
  });

  it('writes no stale redo rows when the abandoned branch was never flushed', async () => {
    const auto = startAutosave(store, db);
    const rename = (name: string) => store.getState().commit(name, (d) => void (d.name = name));
    rename('one');
    rename('two');
    store.getState().undo();
    store.getState().undo();
    rename('three');
    await auto.flush();
    expect((await db.history.toArray()).map((r) => [r.seq, r.label])).toEqual([[1, 'three']]);
    auto.stop();
  });

  it('keeps the lowest truncation point when a flush fails while the history is rewound again', async () => {
    const auto = startAutosave(store, db);
    for (let i = 1; i <= 10; i++) drawWall({ x: 0, y: i * 1000 }, { x: 1000, y: i * 1000 }, 100);
    await auto.flush();
    expect(await db.history.count()).toBe(10);
    for (let i = 0; i < 4; i++) store.getState().undo();
    drawWall({ x: 5000, y: 0 }, { x: 6000, y: 0 }, 100);
    const spy = vi.spyOn(db.projects, 'put').mockImplementationOnce(() => {
      for (let i = 0; i < 3; i++) store.getState().undo();
      drawWall({ x: 7000, y: 0 }, { x: 8000, y: 0 }, 100);
      throw new Error('quota');
    });
    await auto.flush();
    expect(store.getState().saveStatus).toBe('error');
    spy.mockRestore();
    await auto.flush();
    const rows = await db.history.toArray();
    expect(rows.map((r) => r.seq)).toEqual([1, 2, 3, 4, 5]);
    expect(rows[4]!.targetKind).toBe(store.getState().history.entries[4]!.targetKind);
    expect(rows[4]!.patches).toEqual(store.getState().history.entries[4]!.patches);
    expect(Object.keys(store.getState().project.walls)).toHaveLength(5);
    auto.stop();
  });

  it('keeps the journal and reports an error when the write fails', async () => {
    const auto = startAutosave(store, db);
    drawWall({ x: 0, y: 0 }, { x: 1000, y: 0 }, 100);
    const spy = vi.spyOn(db.projects, 'put').mockRejectedValueOnce(new Error('quota'));
    await auto.flush();
    expect(store.getState().saveStatus).toBe('error');
    expect(store.getState().saveMessage).toContain('quota');
    expect(store.getState().journal.puts).toHaveLength(1);
    spy.mockRestore();
    await auto.flush();
    expect(store.getState().saveStatus).toBe('saved');
    expect(await db.history.count()).toBe(1);
    auto.stop();
  });
});

describe('openProject', () => {
  it('rejects a stored document that fails validation', async () => {
    const bad = {
      ...createEmptyProject('Bad'),
      schemaVersion: 1,
      nodes: { x: { id: 'x', levelId: 'l', pos: { x: 1.5, y: 0 } } },
    };
    await db.projects.put({ id: 'bad', name: 'Bad', updatedAt: 'x', doc: bad });
    await expect(openProject(db, 'bad')).rejects.toThrow(/nodes\.x\.pos\.x/);
    expect((await db.projects.get('bad'))?.doc).toEqual(bad);
  });

  it('fails for an unknown id', async () => {
    await expect(openProject(db, 'missing')).rejects.toThrow(/not found/);
  });
});

describe('projects, library and assets', () => {
  it('creates, lists, renames and deletes projects with their history', async () => {
    const a = await createProject(db, 'A');
    await createProject(db, 'B');
    expect((await listProjects(db)).map((p) => p.name).sort()).toEqual(['A', 'B']);
    await renameProject(db, a.id, 'A2');
    expect((await db.projects.get(a.id))?.name).toBe('A2');
    expect(((await db.projects.get(a.id))?.doc as { name: string }).name).toBe('A2');
    await db.history.put({
      projectId: a.id,
      seq: 1,
      at: 'x',
      label: 'x',
      targetKind: 'project',
      targetId: null,
      field: null,
      before: null,
      after: null,
      patches: [],
      inverse: [],
    });
    await deleteProject(db, a.id);
    expect(await db.history.count()).toBe(0);
    expect(await db.projects.count()).toBe(1);
    await renameProject(db, 'ghost', 'x');
  });

  it('stores library items and returns them validated', async () => {
    const item = {
      id: 'i',
      name: 'Cab',
      category: 'storage',
      tags: [],
      createdAt: 'x',
      dims: { w: 1, d: 1, h: 1 },
      parts: [],
    };
    await putLibraryItem(db, item);
    expect(await listLibrary(db)).toEqual([item]);
    expect(await getLibraryItem(db, 'i')).toEqual(item);
    expect(await getLibraryItem(db, 'zzz')).toBeUndefined();
  });

  it('stores identical bytes once and bulk-loads them', async () => {
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    const h1 = await putAsset(db, bytes, 'model/gltf-binary');
    const h2 = await putAsset(db, new Uint8Array([1, 2, 3]).buffer, 'model/gltf-binary');
    expect(h1).toBe(h2);
    expect(h1).toBe(await sha256Hex(bytes));
    expect(await db.assets.count()).toBe(1);
    cacheAsset('other', bytes);
    expect(cachedAsset('other')).toBe(bytes);
    await loadAssets(db, ['nothing']);
    await loadAssets(db, []);
  });
});

describe('putAssets', () => {
  const buf = (...n: number[]) => new Uint8Array(n).buffer;

  it('stores a batch in one transaction, once per distinct content, keeping the order', async () => {
    const first = await putAssets(db, [
      { data: buf(1), mime: 'image/webp' },
      { data: buf(2), mime: 'image/webp' },
      { data: buf(1), mime: 'image/webp' },
    ]);
    expect(first[0]).toBe(first[2]);
    expect(first[0]).toBe(await sha256Hex(buf(1)));
    expect(first[1]).toBe(await sha256Hex(buf(2)));
    expect(await db.assets.count()).toBe(2);
    expect(cachedAsset(first[1]!)).toBeDefined();
    // an existing blob is neither read nor rewritten
    const get = vi.spyOn(db.assets, 'bulkGet');
    const put = vi.spyOn(db.assets, 'bulkPut');
    const again = await putAssets(db, [
      { data: buf(1), mime: 'image/webp' },
      { data: buf(3), mime: 'image/webp' },
    ]);
    expect(again[0]).toBe(first[0]);
    expect(get).not.toHaveBeenCalled();
    expect(put).toHaveBeenCalledTimes(1);
    expect(put.mock.calls[0]![0]).toHaveLength(1);
    expect(await db.assets.count()).toBe(3);
    put.mockClear();
    await putAssets(db, [{ data: buf(3), mime: 'image/webp' }]);
    expect(put).not.toHaveBeenCalled();
    expect(await putAssets(db, [])).toEqual([]);
  });
});

describe('guarded', () => {
  it('turns a storage failure into a status message', async () => {
    expect(await guarded('Could not open', () => Promise.reject(new Error('blocked')))).toBeNull();
    expect(store.getState().saveStatus).toBe('error');
    expect(await guarded('ok', () => Promise.resolve(3))).toBe(3);
  });
});

describe('bootstrap', () => {
  const reload = () => {
    store.setState(store.getInitialState(), true);
    return bootstrap();
  };

  afterEach(() => setDbForTests(null));

  it('reopens the last project on every reload without adding or replacing projects', async () => {
    setDbForTests(db);
    const seeded = await createProject(db, 'My home');
    await setLastProject(db, seeded.id);

    const first = reload();
    expect(isBootstrapDone()).toBe(false);
    await first;
    expect(isBootstrapDone()).toBe(true);
    expect(store.getState().project.id).toBe(seeded.id);
    await reload();
    expect(store.getState().project.id).toBe(seeded.id);

    expect(await db.projects.count()).toBe(1);
    expect(await lastProjectId(db)).toBe(seeded.id);
  });

  it('remembers a project opened from the list even if nothing is edited afterwards', async () => {
    setDbForTests(db);
    const a = await createProject(db, 'A');
    const b = await createProject(db, 'B');
    await setLastProject(db, a.id);
    await reload();
    await switchProject(b.id);
    expect(await lastProjectId(db)).toBe(b.id);
    await reload();
    expect(store.getState().project.id).toBe(b.id);
  });

  it('creates and remembers a first project when nothing is stored', async () => {
    setDbForTests(db);
    await reload();
    expect(await db.projects.count()).toBe(1);
    expect(await lastProjectId(db)).toBe(store.getState().project.id);
  });
});

describe('opening a project with stale linked library copies', () => {
  afterEach(() => setDbForTests(null));

  it('saves the synced parts without writing history rows', async () => {
    setDbForTests(db);
    // build a project with a room and a linked copy, saved with its history
    const auto = startAutosave(store, db);
    drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
    drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
    drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
    drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
    const src = addPreset('cabinet', 1000, 1000)!;
    const item = makeLibraryItem(store.getState().project, src, {
      name: 'Cabinet',
      category: 'furniture',
      tags: [],
    })!;
    const linked = placeLibraryItem(item, 2000, 1000, 'linked')!;
    await auto.flush();
    auto.stop();
    const id = store.getState().project.id;
    const rowsBefore = await db.history.count();
    const cursorBefore = (await db.meta.get(`cursor:${id}`))!.value;
    expect(rowsBefore).toBeGreaterThan(0);

    // the library item changes while the project is closed
    const edited = {
      ...item,
      parts: item.parts.map((p) =>
        p.name === 'Leg front-left'
          ? { ...p, shape: { kind: 'box' as const, size: { x: 90, y: 100, z: 50 } } }
          : p,
      ),
    };
    await putLibraryItem(db, edited);

    store.setState(store.getInitialState(), true);
    await bootstrap();
    expect(store.getState().project.id).toBe(id);
    expect(store.getState().saveStatus).toBe('unsaved');
    await flushSave();

    const leg = (parts: ReturnType<typeof partsOf>) =>
      parts.find((p) => p.name === 'Leg front-left')!.shape as { size: { x: number } };
    const saved = (await db.projects.get(id))!.doc as Project;
    expect(leg(partsOf(saved, linked)).size.x).toBe(90);
    expect(await db.history.count()).toBe(rowsBefore);
    expect((await db.meta.get(`cursor:${id}`))!.value).toBe(cursorBefore);
    expect(store.getState().history.cursor).toBe(cursorBefore);
  });
});
