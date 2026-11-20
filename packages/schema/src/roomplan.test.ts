import { describe, expect, it } from 'vitest';
import { createColorMaterial, createDefaultCalibration, createEmptyProject } from './defaults';
import { NewerSchemaError } from './migrate';
import {
  ROOMPLAN_FORMAT,
  ROOMPLAN_LIMITS,
  RoomplanError,
  assetIdsOf,
  assetPath,
  canonicalJson,
  createEntryGuard,
  extForMime,
  isPrecompressed,
  isSafeEntryName,
  libraryItemIdsOf,
  materialIdsOf,
  parseRoomplanLibrary,
  parseRoomplanManifest,
  planImport,
  remapLibraryItem,
  remapProject,
  roomplanFileName,
  sameContent,
  verifyAssets,
  type RoomplanManifest,
} from './roomplan';
import type { LibraryItem, Material, Part, PartTemplate, Project } from './types';

const H = (c: string) => c.repeat(64);
const rule = { mode: 'fixed', anchor: 'center' } as const;
const resize = { x: rule, y: rule, z: rule };
const zero = { x: 0, y: 0, z: 0 };

function part(id: string, objectId: string, extra: Partial<Part> = {}): Part {
  return {
    id,
    objectId,
    name: id,
    shape: { kind: 'box', size: { x: 100, y: 100, z: 100 } },
    position: zero,
    rotation: zero,
    resize,
    ...extra,
  };
}

function template(extra: Partial<Part>): PartTemplate {
  const { id: _i, objectId: _o, ...t } = part('x', 'y', extra);
  return t;
}

function fixture(): { project: Project; items: LibraryItem[]; materials: Material[] } {
  const p = createEmptyProject('Flat', 'proj');
  p.variants.v1 = {
    id: 'v1',
    roomId: 'r1',
    name: 'Design A',
    floorMaterialId: 'm-floor',
    faceMaterials: { 'w1:left': 'm-wall', 'w2:right': 'm-wall' },
  };
  p.ceilings.c1 = {
    id: 'c1',
    levelId: Object.keys(p.levels)[0]!,
    polygon: [],
    shape: { kind: 'flat', height: 2500 },
    materialId: 'm-ceil',
  };
  p.objects.o1 = {
    id: 'o1',
    name: 'Sofa',
    kind: 'furniture',
    position: zero,
    rotation: zero,
    partIds: ['p1', 'p2'],
    libraryItemId: 'item-sofa',
    linkMode: 'linked',
    includeInPlanExport: true,
    locked: false,
    hidden: false,
  };
  p.objects.o2 = { ...p.objects.o1, id: 'o2', partIds: [], libraryItemId: 'item-sofa' };
  p.objects.o3 = { ...p.objects.o1, id: 'o3', partIds: [] };
  delete p.objects.o3.libraryItemId;
  p.parts.p1 = part('p1', 'o1', { materialId: 'm-part' });
  p.parts.p2 = part('p2', 'o1', { shape: { kind: 'mesh', assetId: H('a'), size: zero } });
  const items: LibraryItem[] = [
    {
      id: 'item-sofa',
      name: 'Sofa',
      category: 'Seating',
      tags: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      dims: { w: 100, d: 100, h: 100 },
      parts: [
        template({ materialId: 'm-item' }),
        template({ shape: { kind: 'mesh', assetId: H('b'), size: zero } }),
      ],
      thumbnailAssetId: H('c'),
    },
  ];
  const materials: Material[] = [
    createColorMaterial('m-floor', 'Oak', '#aa8844'),
    createColorMaterial('m-wall', 'White', '#ffffff'),
    createColorMaterial('m-ceil', 'Ceiling', '#eeeeee'),
    createColorMaterial('m-part', 'Red', '#ff0000'),
    {
      id: 'm-item',
      name: 'Tiles',
      roughness: 0.5,
      source: {
        kind: 'photo',
        originalAssetId: H('d'),
        albedoAssetId: H('e'),
        normalAssetId: H('f'),
        realSize: { w: 600, h: 600 },
        tiling: 'repeat',
        calibration: createDefaultCalibration(),
      },
    },
  ];
  return { project: p, items, materials };
}

const manifest = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  format: ROOMPLAN_FORMAT,
  formatVersion: 1,
  appVersion: '0.5.1',
  schemaVersion: 2,
  exportedAt: '2026-11-20T10:00:00.000Z',
  assets: [],
  ...extra,
});

describe('references', () => {
  it('collects library items, materials and assets the project and its items use', () => {
    const { project, items, materials } = fixture();
    expect(libraryItemIdsOf(project)).toEqual(['item-sofa']);
    expect(materialIdsOf(project, items).sort()).toEqual(
      ['m-ceil', 'm-floor', 'm-item', 'm-part', 'm-wall'].sort(),
    );
    expect(assetIdsOf(project, items, materials).sort()).toEqual(
      ['a', 'b', 'c', 'd', 'e', 'f'].map(H).sort(),
    );
  });

  it('finds nothing in an empty project', () => {
    const p = createEmptyProject('Empty');
    expect(libraryItemIdsOf(p)).toEqual([]);
    expect(materialIdsOf(p, [])).toEqual([]);
    expect(assetIdsOf(p, [], [createColorMaterial('m', 'M', '#000000')])).toEqual([]);
  });
});

describe('names', () => {
  it('maps media types to extensions and knows which are compressed', () => {
    expect(extForMime('model/gltf-binary')).toBe('glb');
    expect(extForMime('image/jpeg')).toBe('jpg');
    expect(extForMime('application/x-thing')).toBe('bin');
    expect(assetPath(H('a'), 'image/png')).toBe(`assets/${H('a')}.png`);
    expect(isPrecompressed('image/webp')).toBe(true);
    expect(isPrecompressed('application/json')).toBe(false);
  });

  it('makes a file name from the project name', () => {
    expect(roomplanFileName('My home')).toBe('My home.roomplan');
    expect(roomplanFileName('a/b:c*?"<>|')).toBe('a-b-c------.roomplan');
    expect(roomplanFileName('  ..  ')).toBe('project.roomplan');
    expect(roomplanFileName('x'.repeat(300))).toHaveLength(120 + '.roomplan'.length);
  });

  it('refuses entry names that could leave the archive', () => {
    for (const ok of ['project.json', 'assets/x.png', 'assets/', 'a/b/c'])
      expect(isSafeEntryName(ok)).toBe(true);
    for (const bad of [
      '',
      '../evil',
      'assets/../../evil',
      '/etc/passwd',
      'C:/windows',
      'assets\\x',
      'a//b',
      './a',
      'a\u0000b',
      'x'.repeat(256),
    ])
      expect(isSafeEntryName(bad)).toBe(false);
  });
});

describe('createEntryGuard', () => {
  const limits = { ...ROOMPLAN_LIMITS, maxEntries: 3, maxTotalBytes: 1000, maxJsonBytes: 500 };

  it('reads the known entries and skips everything else', () => {
    const guard = createEntryGuard(limits);
    expect(guard({ name: 'project.json', originalSize: 10 })).toBe(true);
    expect(guard({ name: `assets/${H('a')}.png`, originalSize: 10 })).toBe(true);
    expect(guard({ name: 'readme.txt', originalSize: 10_000 })).toBe(false);
  });

  it('refuses path traversal, duplicates and too many entries', () => {
    expect(() => createEntryGuard(limits)({ name: '../x', originalSize: 1 })).toThrow(
      /unsafe entry name/,
    );
    const dup = createEntryGuard(limits);
    dup({ name: 'project.json', originalSize: 1 });
    expect(() => dup({ name: 'project.json', originalSize: 1 })).toThrow(/twice/);
    const many = createEntryGuard(limits);
    for (const n of ['a', 'b', 'c']) many({ name: n, originalSize: 1 });
    expect(() => many({ name: 'd', originalSize: 1 })).toThrow(/more than 3 entries/);
  });

  it('caps the unpacked size, per JSON entry and in total', () => {
    expect(() => createEntryGuard(limits)({ name: 'library.json', originalSize: 501 })).toThrow(
      /too large/,
    );
    const bomb = createEntryGuard(limits);
    bomb({ name: `assets/${H('a')}.glb`, originalSize: 600 });
    expect(() => bomb({ name: `assets/${H('b')}.glb`, originalSize: 401 })).toThrow(RoomplanError);
    expect(() =>
      createEntryGuard(limits)({ name: 'manifest.json', originalSize: Number.NaN }),
    ).toThrow(/size/);
    expect(ROOMPLAN_LIMITS.maxTotalBytes).toBe(1024 ** 3);
  });
});

describe('parseRoomplanManifest', () => {
  it('accepts a valid manifest', () => {
    const m = parseRoomplanManifest(manifest());
    expect(m.formatVersion).toBe(1);
  });

  it('refuses another format, a newer format and a newer schema', () => {
    expect(() => parseRoomplanManifest(null)).toThrow(/not a .roomplan file/);
    expect(() => parseRoomplanManifest({ format: 'zip' })).toThrow(RoomplanError);
    expect(() => parseRoomplanManifest(manifest({ formatVersion: 2 }))).toThrow(
      /newer version of the app/,
    );
    expect(() => parseRoomplanManifest(manifest({ schemaVersion: 99 }))).toThrow(NewerSchemaError);
  });

  it('names the first invalid field', () => {
    expect(() =>
      parseRoomplanManifest(manifest({ assets: [{ path: 'x', hash: 'nope', mime: 'a/b' }] })),
    ).toThrow(/manifest.json is not valid: assets.0.hash/);
  });
});

describe('parseRoomplanLibrary', () => {
  it('validates items and materials and refuses duplicate ids', () => {
    const { items, materials } = fixture();
    expect(parseRoomplanLibrary({ items, materials }).materials).toHaveLength(5);
    expect(() => parseRoomplanLibrary({ items, materials: [...materials, materials[0]] })).toThrow(
      /lists m-floor twice/,
    );
    expect(() => parseRoomplanLibrary({ items: [{ id: 'x' }], materials: [] })).toThrow(
      /library.json is not valid/,
    );
  });
});

describe('verifyAssets', () => {
  // a stand-in digest: the bytes in hex, padded to 64 digits (the real one is SHA-256)
  const hex = (d: Uint8Array) =>
    [...d]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .padEnd(64, '0');
  const sha = async (d: Uint8Array) => hex(d);
  const ascii = (t: string) => Uint8Array.from(t, (c) => c.charCodeAt(0));
  const bytes = ascii('hello');
  const hash = hex(bytes);
  const listed = [{ path: assetPath(hash, 'image/png'), hash, mime: 'image/png', bytes: 5 }];

  it('returns the required assets whose bytes hash to their name', async () => {
    const files = new Map([[listed[0]!.path, bytes]]);
    const out = await verifyAssets(listed, files, [hash], sha);
    expect(out).toEqual([{ hash, mime: 'image/png', data: bytes }]);
    expect(await verifyAssets(listed, files, [], sha)).toEqual([]);
  });

  it('refuses a missing asset, a wrong path or size, and a hash mismatch', async () => {
    await expect(verifyAssets(listed, new Map(), [hash], sha)).rejects.toThrow(/missing the asset/);
    await expect(verifyAssets([], new Map(), [hash], sha)).rejects.toThrow(/missing the asset/);
    const wrongPath = [{ ...listed[0]!, path: 'assets/other.png' }];
    await expect(
      verifyAssets(wrongPath, new Map([['assets/other.png', bytes]]), [hash], sha),
    ).rejects.toThrow(/does not match the manifest/);
    const tampered = ascii('jello');
    await expect(
      verifyAssets(listed, new Map([[listed[0]!.path, tampered]]), [hash], sha),
    ).rejects.toThrow(/damaged/);
  });
});

describe('content comparison', () => {
  it('ignores key order', () => {
    expect(canonicalJson({ b: 1, a: [{ d: 1, c: 2 }] })).toBe('{"a":[{"c":2,"d":1}],"b":1}');
    expect(sameContent({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(sameContent({ a: 1 }, { a: 2 })).toBe(false);
  });
});

describe('remapping', () => {
  it('renames every material and library item reference', () => {
    const { project, items } = fixture();
    const maps = {
      materials: { 'm-floor': 'F', 'm-wall': 'W', 'm-ceil': 'C', 'm-part': 'P', 'm-item': 'I' },
      libraryItems: { 'item-sofa': 'S' },
    };
    const out = remapProject(project, maps);
    expect(out.variants.v1!.floorMaterialId).toBe('F');
    expect(out.variants.v1!.faceMaterials).toEqual({ 'w1:left': 'W', 'w2:right': 'W' });
    expect(out.ceilings.c1!.materialId).toBe('C');
    expect(out.parts.p1!.materialId).toBe('P');
    expect(out.parts.p2!.materialId).toBeUndefined();
    expect(out.objects.o1!.libraryItemId).toBe('S');
    expect(out.objects.o3!.libraryItemId).toBeUndefined();
    expect(project.parts.p1!.materialId).toBe('m-part');
    expect(remapLibraryItem(items[0]!, maps.materials).parts[0]!.materialId).toBe('I');
  });

  it('leaves ids that are not in the maps, including inherited names', () => {
    const { project } = fixture();
    project.parts.p1!.materialId = 'toString';
    const out = remapProject(project, { materials: {}, libraryItems: {} });
    expect(out.parts.p1!.materialId).toBe('toString');
    expect(out.objects.o1!.libraryItemId).toBe('item-sofa');
  });
});

describe('planImport', () => {
  const none = { items: new Map(), materials: new Map(), projectIdTaken: false };
  let n = 0;
  const ids = () => `new-${n++}`;

  it('writes everything as it is into an empty database', () => {
    const input = fixture();
    const plan = planImport(input, none, ids);
    expect(plan.project).toEqual(input.project);
    expect(plan.items).toEqual(input.items);
    expect(plan.materials).toEqual(input.materials);
    expect(plan.projectIdChanged).toBe(false);
  });

  it('skips identical rows and gives a fresh id to rows with other content', () => {
    n = 0;
    const input = fixture();
    const existing = {
      materials: new Map<string, unknown>([
        ['m-floor', { ...input.materials[0]!, name: 'Other oak' }],
        ['m-wall', JSON.parse(JSON.stringify(input.materials[1])) as unknown],
      ]),
      items: new Map<string, unknown>([['item-sofa', input.items[0]]]),
      projectIdTaken: true,
    };
    const plan = planImport(input, existing, ids);
    expect(plan.maps.materials).toEqual({ 'm-floor': 'new-0' });
    expect(plan.materials.map((m) => m.id)).toEqual(['new-0', 'm-ceil', 'm-part', 'm-item']);
    // the stored sofa is identical, so it is skipped and the copies keep their link
    expect(plan.items).toEqual([]);
    expect(plan.project.variants.v1!.floorMaterialId).toBe('new-0');
    expect(plan.project.objects.o1!.libraryItemId).toBe('item-sofa');
    expect(plan.projectIdChanged).toBe(true);
    expect(plan.project.id).toBe('new-1');
    expect(plan.project.name).toBe('Flat');
  });

  it('compares an item after its materials are remapped', () => {
    n = 0;
    const input = fixture();
    const existing = {
      materials: new Map<string, unknown>([['m-item', { ...input.materials[4]!, roughness: 1 }]]),
      items: new Map<string, unknown>([['item-sofa', input.items[0]]]),
      projectIdTaken: false,
    };
    const plan = planImport(input, existing, ids);
    expect(plan.maps.materials).toEqual({ 'm-item': 'new-0' });
    expect(plan.maps.libraryItems).toEqual({ 'item-sofa': 'new-1' });
    expect(plan.items[0]!.id).toBe('new-1');
    expect(plan.items[0]!.parts[0]!.materialId).toBe('new-0');
    expect(plan.project.objects.o1!.libraryItemId).toBe('new-1');
    expect(plan.project.objects.o2!.libraryItemId).toBe('new-1');
    expect(plan.project.id).toBe('proj');
  });

  it('never hands out an id that is already used', () => {
    const input = fixture();
    const seq = ['m-wall', 'proj', 'fresh'];
    const plan = planImport(input, { ...none, materials: new Map([['m-floor', {}]]) }, () =>
      seq.shift()!,
    );
    expect(plan.maps.materials['m-floor']).toBe('fresh');
  });

  it('uses nanoid ids by default', () => {
    const input = fixture();
    const plan = planImport(input, { ...none, projectIdTaken: true });
    expect(plan.project.id).toMatch(/^[\w-]{12}$/);
  });
});

it('a manifest type has the fields the exporter writes', () => {
  const m: RoomplanManifest = parseRoomplanManifest(manifest());
  expect(Object.keys(m).sort()).toEqual(
    ['appVersion', 'assets', 'exportedAt', 'format', 'formatVersion', 'schemaVersion'].sort(),
  );
});
