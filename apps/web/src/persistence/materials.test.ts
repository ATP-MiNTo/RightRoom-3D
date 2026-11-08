import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createColorMaterial } from '@rp/schema';
import { RoomPlannerDb } from './db';
import { createProject, listProjects } from './projects';
import { deleteMaterial, listMaterials, putMaterial, putMaterials } from './materials';

let db: RoomPlannerDb;
let n = 0;

beforeEach(() => {
  db = new RoomPlannerDb(`materials-${n++}`);
});
afterEach(async () => {
  db.close();
  await db.delete();
});

describe('materials persistence', () => {
  it('starts empty', async () => {
    expect(await listMaterials(db)).toEqual([]);
  });

  it('stores, replaces and lists materials', async () => {
    const a = createColorMaterial('a', 'Sage', '#aabbcc', 0.5);
    await putMaterial(db, a);
    await putMaterials(db, [createColorMaterial('b', 'Navy', '#000080')]);
    await putMaterial(db, { ...a, name: 'Sage green' });
    const all = await listMaterials(db);
    expect(all.map((m) => m.name).sort()).toEqual(['Navy', 'Sage green']);
  });

  it('putMaterials with nothing is a no-op', async () => {
    await putMaterials(db, []);
    expect(await db.materials.count()).toBe(0);
  });

  it('deletes several ids at once and ignores an empty call', async () => {
    await putMaterials(
      db,
      ['a', 'b', 'c'].map((id) => createColorMaterial(id, id, '#112233')),
    );
    await deleteMaterial(db);
    expect(await db.materials.count()).toBe(3);
    await deleteMaterial(db, 'a', 'c');
    expect((await listMaterials(db)).map((m) => m.id)).toEqual(['b']);
  });

  it('skips invalid rows without removing them', async () => {
    await putMaterial(db, createColorMaterial('ok', 'Fine', '#112233'));
    await db.materials.put({
      id: 'bad',
      name: 'Broken',
      source: { kind: 'color', hex: 'red' },
    } as never);
    expect((await listMaterials(db)).map((m) => m.id)).toEqual(['ok']);
    expect(await db.materials.count()).toBe(2);
  });
});

describe('Dexie version 2 upgrade', () => {
  it('keeps version 1 data and adds an empty materials store', async () => {
    const name = `upgrade-${n++}`;
    const old = new Dexie(name);
    old.version(1).stores({
      projects: 'id, updatedAt',
      assets: 'hash',
      library: 'id, category',
      history: '[projectId+seq]',
      snapshots: 'id',
      meta: 'key',
    });
    await old.table('projects').put({ id: 'p1', name: 'Old home', updatedAt: 't', doc: {} });
    await old.table('meta').put({ key: 'k', value: 1 });
    old.close();

    const upgraded = new RoomPlannerDb(name);
    try {
      expect((await listProjects(upgraded)).map((p) => p.name)).toEqual(['Old home']);
      expect((await upgraded.meta.get('k'))?.value).toBe(1);
      expect(await listMaterials(upgraded)).toEqual([]);
      await createProject(upgraded, 'New');
      await putMaterial(upgraded, createColorMaterial('m', 'Paint', '#ffffff'));
      expect(await listMaterials(upgraded)).toHaveLength(1);
    } finally {
      upgraded.close();
      await upgraded.delete();
    }
  });
});
