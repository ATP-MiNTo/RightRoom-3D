import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyProject } from '@rp/schema';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { cacheAsset, cachedAsset, loadAssets, putAsset, sha256Hex } from './assets';
import { startAutosave } from './autosave';
import { RoomPlannerDb } from './db';
import { putLibraryItem, listLibrary, getLibraryItem } from './library';
import { openProject } from './load';
import {
  createProject,
  deleteProject,
  lastProjectId,
  listProjects,
  renameProject,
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

describe('guarded', () => {
  it('turns a storage failure into a status message', async () => {
    expect(await guarded('Could not open', () => Promise.reject(new Error('blocked')))).toBeNull();
    expect(store.getState().saveStatus).toBe('error');
    expect(await guarded('ok', () => Promise.resolve(3))).toBe(3);
  });
});
