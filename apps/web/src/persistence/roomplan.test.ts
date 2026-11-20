import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { strToU8, unzipSync, zipSync } from 'fflate';
import {
  NewerSchemaError,
  ROOMPLAN_FORMAT,
  ROOMPLAN_LIMITS,
  RoomplanError,
  createColorMaterial,
  createDefaultCalibration,
  createEmptyProject,
  type LibraryItem,
  type Material,
  type Project,
} from '@rp/schema';
import { putAssets, sha256Hex } from './assets';
import { cursorKey } from './autosave';
import { RoomPlannerDb } from './db';
import { lastExportAt } from './projects';
import {
  buildRoomplanZip,
  collectExport,
  exportProjectFile,
  importRoomplan,
  readRoomplanZip,
} from './roomplan';

const dbs: RoomPlannerDb[] = [];
let n = 0;
const freshDb = () => {
  const db = new RoomPlannerDb(`roomplan-${n++}`);
  dbs.push(db);
  return db;
};
afterEach(async () => {
  vi.restoreAllMocks();
  for (const db of dbs.splice(0)) {
    db.close();
    await db.delete();
  }
});

const bytesOf = (text: string) => strToU8(text).buffer;
const rule = { mode: 'stretch', anchor: 'center' } as const;
const resize = { x: rule, y: rule, z: rule };
const zero = { x: 0, y: 0, z: 0 };

interface Seed {
  project: Project;
  item: LibraryItem;
  materials: Material[];
  hashes: { glb: string; itemGlb: string; thumb: string; photo: string; albedo: string };
}

/**
 * A project with a floor and wall material, a ceiling material, a GLB part and a linked copy of a
 * library item that has its own GLB, a thumbnail and a photo material; plus rows nothing uses.
 */
async function seed(db: RoomPlannerDb): Promise<Seed> {
  const [glb, itemGlb, thumb, photo, albedo, unused] = await putAssets(db, [
    { data: bytesOf('glTF project mesh'), mime: 'model/gltf-binary' },
    { data: bytesOf('glTF item mesh'), mime: 'model/gltf-binary' },
    { data: bytesOf('PNG thumbnail'), mime: 'image/png' },
    { data: bytesOf('JPEG photo'), mime: 'image/jpeg' },
    { data: bytesOf('WEBP albedo'), mime: 'image/webp' },
    { data: bytesOf('not used'), mime: 'image/png' },
  ]);
  void unused;
  const materials: Material[] = [
    createColorMaterial('m-floor', 'Oak', '#aa8844'),
    createColorMaterial('m-wall', 'White', '#ffffff'),
    createColorMaterial('m-ceil', 'Ceiling', '#eeeeee'),
    {
      id: 'm-tile',
      name: 'Tiles',
      roughness: 0.4,
      source: {
        kind: 'photo',
        originalAssetId: photo!,
        albedoAssetId: albedo!,
        realSize: { w: 600, h: 600 },
        tiling: 'repeat',
        calibration: createDefaultCalibration(),
      },
    },
  ];
  const item: LibraryItem = {
    id: 'item-1',
    name: 'Cabinet',
    category: 'Storage',
    tags: ['oak'],
    createdAt: '2026-11-01T00:00:00.000Z',
    dims: { w: 600, d: 400, h: 800 },
    parts: [
      {
        name: 'Body',
        shape: { kind: 'box', size: { x: 600, y: 800, z: 400 } },
        position: { x: 0, y: 400, z: 0 },
        rotation: zero,
        materialId: 'm-tile',
        resize,
      },
      {
        name: 'Handle',
        shape: { kind: 'mesh', assetId: itemGlb!, size: { x: 10, y: 10, z: 10 } },
        position: zero,
        rotation: zero,
        resize,
      },
    ],
    thumbnailAssetId: thumb!,
  };
  const p = createEmptyProject('Flat', 'proj-1');
  const levelId = Object.keys(p.levels)[0]!;
  p.rooms.r1 = {
    id: 'r1',
    levelId,
    name: 'Room',
    wallIds: [],
    variantIds: ['v1'],
    activeVariantId: 'v1',
  };
  p.variants.v1 = {
    id: 'v1',
    roomId: 'r1',
    name: 'Design A',
    floorMaterialId: 'm-floor',
    faceMaterials: { 'w1:left': 'm-wall' },
  };
  p.ceilings.c1 = {
    id: 'c1',
    levelId,
    polygon: [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1000 },
    ],
    shape: { kind: 'flat', height: 2500 },
    materialId: 'm-ceil',
  };
  const obj = {
    name: 'Cabinet',
    kind: 'furniture' as const,
    position: zero,
    rotation: zero,
    includeInPlanExport: true,
    locked: false,
    hidden: false,
  };
  p.objects.o1 = { ...obj, id: 'o1', partIds: ['p1'], libraryItemId: 'item-1', linkMode: 'linked' };
  p.objects.o2 = { ...obj, id: 'o2', name: 'Sofa', partIds: ['p2'] };
  p.parts.p1 = {
    id: 'p1',
    objectId: 'o1',
    ...item.parts[0]!,
  };
  p.parts.p2 = {
    id: 'p2',
    objectId: 'o2',
    name: 'Sofa',
    shape: { kind: 'mesh', assetId: glb!, size: { x: 2000, y: 800, z: 900 } },
    position: zero,
    rotation: zero,
    resize,
  };
  await db.transaction('rw', db.projects, db.library, db.materials, async () => {
    await db.projects.put({ id: p.id, name: p.name, updatedAt: '2026-11-20T00:00:00Z', doc: p });
    await db.library.bulkPut([item, { ...item, id: 'item-unused', name: 'Unused' }]);
    await db.materials.bulkPut([...materials, createColorMaterial('m-unused', 'Spare', '#123456')]);
  });
  return {
    project: p,
    item,
    materials,
    hashes: { glb: glb!, itemGlb: itemGlb!, thumb: thumb!, photo: photo!, albedo: albedo! },
  };
}

const sorted = <T extends { id: string }>(rows: T[]) =>
  [...rows].sort((a, b) => a.id.localeCompare(b.id));

/** A zip built by hand from an export, with entries replaced or removed. */
async function tamper(
  db: RoomPlannerDb,
  change: (files: Record<string, Uint8Array>) => void,
): Promise<Uint8Array> {
  const { bytes } = await exportProjectFile(db, 'proj-1');
  const files = unzipSync(bytes);
  change(files);
  return zipSync(files);
}

describe('export', () => {
  it('collects only what the project uses, in one read transaction', async () => {
    const db = freshDb();
    const s = await seed(db);
    const spy = vi.spyOn(db, 'transaction');
    const c = await collectExport(db, 'proj-1');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0]).toBe('r');
    expect(c.project).toEqual(s.project);
    expect(c.library.items.map((i) => i.id)).toEqual(['item-1']);
    expect(c.library.materials.map((m) => m.id).sort()).toEqual(
      ['m-ceil', 'm-floor', 'm-tile', 'm-wall'].sort(),
    );
    expect(c.assets.map((a) => a.hash).sort()).toEqual(Object.values(s.hashes).sort());
    expect(c.manifest).toMatchObject({
      format: ROOMPLAN_FORMAT,
      formatVersion: 1,
      schemaVersion: 2,
      appVersion: __APP_VERSION__,
    });
  });

  it('writes the manifest, project, library and one file per asset, and records the time', async () => {
    const db = freshDb();
    const s = await seed(db);
    expect(await lastExportAt(db)).toBeNull();
    const { fileName, bytes } = await exportProjectFile(db, 'proj-1');
    expect(fileName).toBe('Flat.roomplan');
    const names = Object.keys(unzipSync(bytes)).sort();
    expect(names).toEqual(
      [
        'library.json',
        'manifest.json',
        'project.json',
        `assets/${s.hashes.glb}.glb`,
        `assets/${s.hashes.itemGlb}.glb`,
        `assets/${s.hashes.thumb}.png`,
        `assets/${s.hashes.photo}.jpg`,
        `assets/${s.hashes.albedo}.webp`,
      ].sort(),
    );
    expect(await lastExportAt(db)).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  it('refuses a project whose asset is missing, and an unknown project', async () => {
    const db = freshDb();
    const s = await seed(db);
    await db.assets.delete(s.hashes.thumb);
    await expect(collectExport(db, 'proj-1')).rejects.toThrow(/missing from this browser/);
    await expect(collectExport(db, 'nope')).rejects.toThrow(/not found/);
  });
});

describe('round trip', () => {
  it('imports into a fresh database exactly as exported', async () => {
    const source = freshDb();
    const s = await seed(source);
    const { bytes } = await exportProjectFile(source, 'proj-1');

    const target = freshDb();
    const result = await importRoomplan(target, bytes);
    expect(result).toEqual({
      projectId: 'proj-1',
      name: 'Flat',
      projectIdChanged: false,
      renamedItems: 0,
      renamedMaterials: 0,
    });
    const row = await target.projects.get('proj-1');
    expect(row?.doc).toEqual(s.project);
    expect(row?.name).toBe('Flat');
    expect(await target.library.toArray()).toEqual([s.item]);
    expect(sorted(await target.materials.toArray())).toEqual(sorted(s.materials));
    const assets = await target.assets.toArray();
    expect(assets).toHaveLength(5);
    for (const a of assets) {
      const original = (await source.assets.get(a.hash))!;
      expect(a.mime).toBe(original.mime);
      expect(a.bytes).toBe(original.bytes);
      expect(new Uint8Array(a.data)).toEqual(new Uint8Array(original.data));
      expect(await sha256Hex(a.data)).toBe(a.hash);
    }
    expect(await target.history.count()).toBe(0);
  });

  it('a second import of the same file adds a new project and reuses identical rows', async () => {
    const db = freshDb();
    const s = await seed(db);
    const { bytes } = await exportProjectFile(db, 'proj-1');
    const putSpy = vi.spyOn(db.assets, 'bulkPut');
    const result = await importRoomplan(db, bytes);
    expect(result.projectIdChanged).toBe(true);
    expect(result.projectId).not.toBe('proj-1');
    expect(result.renamedItems + result.renamedMaterials).toBe(0);
    expect(putSpy).not.toHaveBeenCalled();
    const copy = (await db.projects.get(result.projectId))!;
    expect(copy.name).toBe('Flat');
    expect(copy.doc).toEqual({ ...s.project, id: result.projectId });
    expect(await db.projects.count()).toBe(2);
    expect(await db.library.count()).toBe(2);
    expect(await db.materials.count()).toBe(5);
  });

  it('imports a changed library item and material as copies and relinks the project', async () => {
    const db = freshDb();
    await seed(db);
    const { bytes } = await exportProjectFile(db, 'proj-1');
    await db.materials.update('m-floor', { name: 'Walnut' });
    await db.library.update('item-1', { name: 'Renamed cabinet' });
    const result = await importRoomplan(db, bytes);
    expect(result.renamedMaterials).toBe(1);
    expect(result.renamedItems).toBe(1);
    const doc = (await db.projects.get(result.projectId))!.doc as Project;
    const floor = doc.variants.v1!.floorMaterialId!;
    expect(floor).not.toBe('m-floor');
    expect((await db.materials.get(floor))?.name).toBe('Oak');
    expect((await db.materials.get('m-floor'))?.name).toBe('Walnut');
    const itemId = doc.objects.o1!.libraryItemId!;
    expect(itemId).not.toBe('item-1');
    expect((await db.library.get(itemId))?.name).toBe('Cabinet');
    expect(doc.variants.v1!.faceMaterials['w1:left']).toBe('m-wall');
  });

  it('starts the imported project with no history even if old rows used its id', async () => {
    const source = freshDb();
    await seed(source);
    const { bytes } = await exportProjectFile(source, 'proj-1');
    const target = freshDb();
    await target.history.put({
      projectId: 'proj-1',
      seq: 1,
      at: '2026-01-01T00:00:00Z',
      label: 'Old',
      targetKind: 'project',
      targetId: null,
      field: null,
      before: null,
      after: null,
      patches: [],
      inverse: [],
    });
    await target.meta.put({ key: cursorKey('proj-1'), value: 1 });
    await importRoomplan(target, bytes);
    expect(await target.history.count()).toBe(0);
    expect(await target.meta.get(cursorKey('proj-1'))).toBeUndefined();
  });
});

describe('import refuses', () => {
  const nothingWritten = async (db: RoomPlannerDb) => {
    expect(await db.projects.count()).toBe(0);
    expect(await db.library.count()).toBe(0);
    expect(await db.materials.count()).toBe(0);
    expect(await db.assets.count()).toBe(0);
  };

  let source: RoomPlannerDb;
  let target: RoomPlannerDb;
  beforeEach(async () => {
    source = freshDb();
    target = freshDb();
    await seed(source);
  });

  it('a file that is not a zip', async () => {
    await expect(importRoomplan(target, strToU8('hello'))).rejects.toThrow(
      /not a valid .roomplan zip/,
    );
    await nothingWritten(target);
  });

  it('a zip without project.json or with broken JSON', async () => {
    const noProject = await tamper(source, (f) => delete f['project.json']);
    await expect(importRoomplan(target, noProject)).rejects.toThrow(/no project.json/);
    const broken = await tamper(source, (f) => (f['library.json'] = strToU8('{')));
    await expect(importRoomplan(target, broken)).rejects.toThrow(/library.json .* not valid JSON/);
    const invalid = await tamper(
      source,
      (f) => (f['project.json'] = strToU8('{"schemaVersion":2}')),
    );
    await expect(importRoomplan(target, invalid)).rejects.toThrow(/not a valid project/);
    const other = await tamper(source, (f) => (f['manifest.json'] = strToU8('{"format":"x"}')));
    await expect(importRoomplan(target, other)).rejects.toThrow(/not a .roomplan file/);
    await nothingWritten(target);
  });

  it('a newer project schema', async () => {
    const newer = await tamper(source, (f) => {
      const doc = JSON.parse(new TextDecoder().decode(f['project.json'])) as Project;
      f['project.json'] = strToU8(JSON.stringify({ ...doc, schemaVersion: 99 }));
    });
    await expect(importRoomplan(target, newer)).rejects.toThrow(NewerSchemaError);
    const manifest = await tamper(source, (f) => {
      const m = JSON.parse(new TextDecoder().decode(f['manifest.json'])) as object;
      f['manifest.json'] = strToU8(JSON.stringify({ ...m, schemaVersion: 99 }));
    });
    await expect(importRoomplan(target, manifest)).rejects.toThrow(/newer version of the app/);
    await nothingWritten(target);
  });

  it('a missing asset and an asset whose bytes do not match its hash', async () => {
    let name = '';
    const missing = await tamper(source, (f) => {
      name = Object.keys(f).find((k) => k.endsWith('.png'))!;
      delete f[name];
    });
    await expect(importRoomplan(target, missing)).rejects.toThrow(/missing the asset/);
    const damaged = await tamper(source, (f) => {
      const k = Object.keys(f).find((x) => x.endsWith('.png'))!;
      f[k] = strToU8('PNG thumbnaiL');
    });
    await expect(importRoomplan(target, damaged)).rejects.toThrow(/damaged/);
    await nothingWritten(target);
  });

  it('path traversal, too many entries and too many bytes', async () => {
    const traversal = await tamper(source, (f) => (f['../../evil.txt'] = strToU8('x')));
    await expect(importRoomplan(target, traversal)).rejects.toThrow(/unsafe entry name/);
    const { bytes } = await exportProjectFile(source, 'proj-1');
    await expect(
      importRoomplan(target, bytes, { ...ROOMPLAN_LIMITS, maxEntries: 3 }),
    ).rejects.toThrow(/more than 3 entries/);
    await expect(
      importRoomplan(target, bytes, { ...ROOMPLAN_LIMITS, maxTotalBytes: 100 }),
    ).rejects.toThrow(RoomplanError);
    await expect(
      importRoomplan(target, bytes, { ...ROOMPLAN_LIMITS, maxFileBytes: 100 }),
    ).rejects.toThrow(/larger than/);
    await nothingWritten(target);
  });

  it('an entry whose header lies about its size', () => {
    const withDeclared = (size: number) => {
      const zip = zipSync({ 'project.json': [strToU8('x'.repeat(1000)), { level: 9 }] });
      // the central directory record of the only entry: uncompressed size at offset 24
      const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
      let end = zip.byteLength - 22;
      while (view.getUint32(end, true) !== 0x06054b50) end--;
      view.setUint32(view.getUint32(end + 16, true) + 24, size, true);
      return zip;
    };
    // declared small: the unzipper writes no more than the declared size (memory stays bounded)
    expect(readRoomplanZip(withDeclared(10)).get('project.json')).toHaveLength(10);
    // declared larger than the data: refused as damaged
    expect(() => readRoomplanZip(withDeclared(5000))).toThrow(/damaged/);
  });

  it('and writes nothing when the write itself fails', async () => {
    const { bytes } = await exportProjectFile(source, 'proj-1');
    vi.spyOn(target.projects, 'put').mockRejectedValue(new Error('quota'));
    await expect(importRoomplan(target, bytes)).rejects.toThrow(/quota/);
    vi.restoreAllMocks();
    await nothingWritten(target);
  });
});

it('stores already-compressed assets without deflating them', async () => {
  const db = freshDb();
  await seed(db);
  const contents = await collectExport(db, 'proj-1');
  const zip = buildRoomplanZip(contents);
  const methods: Record<string, number> = {};
  unzipSync(zip, {
    filter: (f) => {
      methods[f.name] = f.compression;
      return false;
    },
  });
  expect(methods['project.json']).toBe(8);
  for (const [name, method] of Object.entries(methods))
    if (name.startsWith('assets/')) expect(method).toBe(0);
});
