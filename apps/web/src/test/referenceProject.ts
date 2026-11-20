import { detectRooms, faceRoomsByWall, innerRoom, type GraphIn } from '@rp/geometry';
import {
  LAMP_LUMENS,
  PRESET_KELVIN,
  createColorMaterial,
  faceKey,
  type AxisRule,
  type HistoryEntry,
  type Id,
  type LibraryItem,
  type LightSource,
  type Material,
  type Opening,
  type Part,
  type PartShape,
  type PartTemplate,
  type Project,
  type SceneObject,
  type Vec3,
} from '@rp/schema';

/**
 * The TECH_SPEC reference project for performance work: home size (10 rooms, 300 objects) with a
 * full history. Pure and deterministic: the same options always give the same document, ids
 * included, so timings from unit tests, the node script and the e2e spec describe the same
 * project. No DOM, no storage, no store.
 */
export interface ReferenceOptions {
  /** Rooms in a grid of `cols` columns; the default 10 is 5 x 2. */
  rooms?: number;
  cols?: number;
  objects?: number;
  history?: number;
  seed?: number;
}

export interface ReferenceProject {
  project: Project;
  entries: HistoryEntry[];
  cursor: number;
  library: LibraryItem[];
  materials: Material[];
}

/** mulberry32: small, fast and the same on every platform. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CELL_W = 4200;
const CELL_D = 3600;
const EXTERIOR = 200;
const INTERIOR = 100;
const CEILING = 2700;
const BASE_TIME = Date.UTC(2026, 0, 5, 9, 0, 0);

const stretch: AxisRule = { mode: 'stretch', anchor: 'min' };
const fixed = (anchor: AxisRule['anchor']): AxisRule => ({ mode: 'fixed', anchor });
const allStretch = { x: stretch, y: stretch, z: stretch };
const legRule = { x: fixed('min'), y: fixed('min'), z: fixed('min') };
const rot0 = { x: 0, y: 0, z: 0 };
const box = (x: number, y: number, z: number): PartShape => ({ kind: 'box', size: { x, y, z } });
const tpl = (
  name: string,
  shape: PartShape,
  position: Vec3,
  materialId: Id,
  resize: Part['resize'] = allStretch,
): PartTemplate => ({
  name,
  // every stored length is a whole mm
  shape: JSON.parse(JSON.stringify(shape), (_, v: unknown) =>
    typeof v === 'number' ? Math.round(v) : v,
  ) as PartShape,
  position: { x: Math.round(position.x), y: Math.round(position.y), z: Math.round(position.z) },
  rotation: rot0,
  materialId,
  resize,
});

const PALETTE: [string, string][] = [
  ['Oak', '#b48a5a'],
  ['Walnut', '#6b4a2f'],
  ['White', '#f2f0eb'],
  ['Charcoal', '#3a3b3d'],
  ['Sage', '#9aab8e'],
  ['Clay', '#c27c5b'],
  ['Navy', '#2f3d5c'],
  ['Sand', '#d9c7a6'],
];
const matId = (i: number): Id => `ref-mat-${i % PALETTE.length}`;

function legs(w: number, d: number, h: number, materialId: Id): PartTemplate[] {
  const x = w / 2 - 25;
  const z = d / 2 - 25;
  return [
    [-x, -z],
    [x, -z],
    [-x, z],
    [x, z],
  ].map(([lx, lz], i) =>
    tpl(`Leg ${i + 1}`, box(50, h, 50), { x: lx!, y: h / 2, z: lz! }, materialId, legRule),
  );
}

/** The few library items the copies come from: chairs and tables repeat across every room. */
function libraryItems(): LibraryItem[] {
  const item = (
    id: Id,
    name: string,
    category: string,
    parts: PartTemplate[],
    dims: LibraryItem['dims'],
  ): LibraryItem => ({
    id,
    name,
    category,
    tags: ['reference'],
    createdAt: new Date(BASE_TIME).toISOString(),
    dims,
    parts,
  });
  return [
    item(
      'ref-lib-chair',
      'Dining chair',
      'Seating',
      [
        tpl('Seat', box(450, 40, 450), { x: 0, y: 450, z: 0 }, matId(0)),
        tpl('Back', box(450, 450, 30), { x: 0, y: 695, z: -210 }, matId(0)),
        ...legs(450, 450, 430, matId(1)),
      ],
      { w: 450, d: 450, h: 920 },
    ),
    item(
      'ref-lib-table',
      'Dining table',
      'Tables',
      [
        tpl('Top', box(1400, 30, 800), { x: 0, y: 735, z: 0 }, matId(1)),
        ...legs(1400, 800, 720, matId(3)),
      ],
      { w: 1400, d: 800, h: 750 },
    ),
    item(
      'ref-lib-stool',
      'Stool',
      'Seating',
      [
        tpl(
          'Seat',
          { kind: 'cylinder', radius: 180, height: 40 },
          { x: 0, y: 630, z: 0 },
          matId(4),
        ),
        tpl(
          'Stem',
          { kind: 'cylinder', radius: 25, height: 610 },
          { x: 0, y: 305, z: 0 },
          matId(3),
        ),
      ],
      { w: 360, d: 360, h: 650 },
    ),
    item(
      'ref-lib-sofa',
      'Sofa',
      'Seating',
      [
        tpl('Base', box(1600, 420, 850), { x: 0, y: 210, z: 0 }, matId(6)),
        tpl('Back', box(1600, 400, 180), { x: 0, y: 620, z: -335 }, matId(6)),
        tpl('Arm left', box(160, 220, 850), { x: -720, y: 530, z: 0 }, matId(6)),
        tpl('Arm right', box(160, 220, 850), { x: 720, y: 530, z: 0 }, matId(6)),
      ],
      { w: 1600, d: 850, h: 820 },
    ),
  ];
}

/** Parametric one-offs with 1 to 4 parts, each with its own size and material. */
function oneOff(r: () => number, k: number): { name: string; parts: PartTemplate[] } {
  const w = 400 + Math.round(r() * 8) * 50;
  const d = 300 + Math.round(r() * 6) * 50;
  const h = 400 + Math.round(r() * 12) * 50;
  const m = matId(k);
  switch (k % 4) {
    case 0:
      return { name: 'Box', parts: [tpl('Box', box(w, h, d), { x: 0, y: h / 2, z: 0 }, m)] };
    case 1:
      return {
        name: 'Side table',
        parts: [
          tpl('Top', box(w, 30, d), { x: 0, y: h - 15, z: 0 }, m),
          tpl('Shelf', box(w - 60, 20, d - 60), { x: 0, y: 150, z: 0 }, m),
          tpl(
            'Panel',
            box(30, h - 30, d),
            { x: -(w / 2 - 15), y: (h - 30) / 2, z: 0 },
            matId(k + 1),
          ),
        ],
      };
    case 2:
      return {
        name: 'Cabinet',
        parts: [
          tpl('Carcass', box(w, h - 100, d - 18), { x: 0, y: 100 + (h - 100) / 2, z: -9 }, m),
          tpl(
            'Door left',
            box(w / 2 - 6, h - 130, 18),
            { x: -w / 4, y: 100 + (h - 100) / 2, z: d / 2 - 9 },
            matId(k + 2),
          ),
          tpl(
            'Door right',
            box(w / 2 - 6, h - 130, 18),
            { x: w / 4, y: 100 + (h - 100) / 2, z: d / 2 - 9 },
            matId(k + 2),
          ),
          tpl('Plinth', box(w - 40, 100, d - 60), { x: 0, y: 50, z: 0 }, matId(3)),
        ],
      };
    default:
      return {
        name: 'Planter',
        parts: [
          tpl(
            'Pot',
            { kind: 'cylinder', radius: Math.round(d / 2), height: h / 2 },
            { x: 0, y: h / 4, z: 0 },
            m,
          ),
          tpl(
            'Plant',
            { kind: 'cylinder', radius: Math.round(d / 2) + 50, height: h / 2 },
            { x: 0, y: (3 * h) / 4, z: 0 },
            matId(4),
          ),
        ],
      };
  }
}

const nodeId = (i: number, j: number): Id => `ref-n-${i}-${j}`;
const hWall = (i: number, j: number): Id => `ref-wh-${i}-${j}`;
const vWall = (i: number, j: number): Id => `ref-wv-${i}-${j}`;

/**
 * Builds the reference project: `rooms` rooms in a grid of shared walls (thick exterior, thin
 * interior), a door on most interior walls and a window on every exterior one, one ceiling
 * section per room, floor and wall materials, a ceiling lamp per room plus floor lamps, and
 * `objects` objects: about two thirds copies of four library items (chairs, stools, tables,
 * sofas), the rest parametric one-offs of 1 to 4 parts. History is `history` object moves that
 * end in the stored document, so undo after a reload walks back through real states.
 */
export function referenceProject(opts: ReferenceOptions = {}): ReferenceProject {
  const roomCount = opts.rooms ?? 10;
  const cols = opts.cols ?? Math.min(5, roomCount);
  const rows = Math.ceil(roomCount / cols);
  const objectCount = opts.objects ?? 300;
  const historyCount = opts.history ?? 5000;
  const r = rng(opts.seed ?? 1);
  const levelId = 'ref-level';
  const id = 'ref-project';

  const project: Project = {
    schemaVersion: 2,
    id,
    name: 'Reference home',
    units: 'metric',
    site: { lat: 52.37, lng: 4.9, northDeg: 0, dateTime: new Date(BASE_TIME).toISOString() },
    levels: { [levelId]: { id: levelId, name: 'Level 1', elevation: 0 } },
    nodes: {},
    walls: {},
    rooms: {},
    openings: {},
    ceilings: {},
    variants: {},
    objects: {},
    parts: {},
    lights: {},
    environment: { mood: 'day' },
  };

  // Grid nodes and walls; a cell exists for each room, so a partial last row has no walls past it.
  const cellExists = (i: number, j: number) =>
    i >= 0 && j >= 0 && i < cols && j < rows && j * cols + i < roomCount;
  const addNode = (i: number, j: number) => {
    const nid = nodeId(i, j);
    project.nodes[nid] ??= { id: nid, levelId, pos: { x: i * CELL_W, y: j * CELL_D } };
    return nid;
  };
  const addWall = (wid: Id, a: Id, b: Id, exterior: boolean) => {
    project.walls[wid] = {
      id: wid,
      levelId,
      startNodeId: a,
      endNodeId: b,
      thickness: exterior ? EXTERIOR : INTERIOR,
      faces: {
        left: { skirting: { height: 80, depth: 12 } },
        right: { skirting: { height: 80, depth: 12 } },
      },
    };
  };
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i < cols; i++) {
      const above = cellExists(i, j - 1);
      const below = cellExists(i, j);
      if (above || below) addWall(hWall(i, j), addNode(i, j), addNode(i + 1, j), above !== below);
    }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i <= cols; i++) {
      const left = cellExists(i - 1, j);
      const right = cellExists(i, j);
      if (left || right) addWall(vWall(i, j), addNode(i, j), addNode(i, j + 1), left !== right);
    }

  // Rooms as the wall graph detects them, with the ids reconcile would keep.
  const g: GraphIn = { nodes: {}, walls: {} };
  for (const n of Object.values(project.nodes)) g.nodes[n.id] = n.pos;
  for (const w of Object.values(project.walls))
    g.walls[w.id] = { id: w.id, a: w.startNodeId, b: w.endNodeId, thickness: w.thickness };
  const detected = detectRooms(g).sort((a, b) => a.key.localeCompare(b.key));
  const faces = faceRoomsByWall(g, detected, (d) => d.key);
  const rooms = detected.map((d, k) => {
    const roomId = `ref-room-${k + 1}`;
    const variantId = `ref-var-${k + 1}`;
    const inner = innerRoom(g, d).polygon;
    const xs = inner.map((p) => p.x);
    const ys = inner.map((p) => p.y);
    const rect = {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
    };
    project.rooms[roomId] = {
      id: roomId,
      levelId,
      name: `Room ${k + 1}`,
      wallIds: d.wallIds,
      variantIds: [variantId],
      activeVariantId: variantId,
    };
    const faceMaterials: Record<string, Id> = {};
    // one accent wall per room: the face of its first wall that looks into the room
    const first = d.wallIds[0]!;
    const side = faces.get(first)?.left === d.key ? 'left' : 'right';
    faceMaterials[faceKey(first, side)] = matId(k + 2);
    project.variants[variantId] = {
      id: variantId,
      roomId,
      name: 'Design A',
      ...(k % 2 === 0 ? { floorMaterialId: matId(k) } : {}),
      faceMaterials,
    };
    const ceilingId = `ref-ceil-${k + 1}`;
    project.ceilings[ceilingId] = {
      id: ceilingId,
      levelId,
      polygon: inner,
      shape: { kind: 'flat', height: CEILING },
      ...(k % 3 === 0 ? { materialId: matId(2) } : {}),
    };
    return { roomId, variantId, rect };
  });

  // Openings: a door in the middle of most interior walls, a window on every exterior wall.
  let o = 0;
  for (const w of Object.values(project.walls)) {
    const a = project.nodes[w.startNodeId]!.pos;
    const b = project.nodes[w.endNodeId]!.pos;
    const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    const exterior = w.thickness === EXTERIOR;
    if (!exterior && o % 5 === 4) {
      o++;
      continue;
    }
    const kind: Opening['kind'] = exterior
      ? o % 3 === 0
        ? 'fixedWindow'
        : 'casementWindow'
      : o % 4 === 0
        ? 'slidingDoor'
        : 'swingDoor';
    const width =
      kind === 'slidingDoor'
        ? 1800
        : kind === 'swingDoor'
          ? 900
          : kind === 'fixedWindow'
            ? 1200
            : 1000;
    const opening: Opening = {
      id: `ref-open-${o}`,
      wallId: w.id,
      kind,
      offset: Math.round((length - width) / 2),
      width,
      height: exterior ? 1200 : 2100,
      sill: exterior ? 900 : 0,
      frame: { depth: Math.min(w.thickness, 100), width: 50 },
    };
    if (kind === 'swingDoor' || kind === 'casementWindow') {
      opening.hinge = o % 2 ? 'left' : 'right';
      opening.swing = 'in';
    }
    if (kind === 'slidingDoor') {
      opening.panels = 2;
      opening.fixedPanel = 'none';
    }
    if (exterior && o % 4 === 1) opening.opacity = 40;
    project.openings[opening.id] = opening;
    o++;
  }

  // Lamps: a ceiling lamp per room, and a floor lamp in every other room.
  const lamp = (
    lid: Id,
    kind: LightSource['kind'],
    room: (typeof rooms)[number],
    x: number,
    y: number,
    z: number,
  ) => {
    project.lights[lid] = {
      id: lid,
      kind,
      roomId: room.roomId,
      variantId: room.variantId,
      position: { x: Math.round(x), y, z: Math.round(z) },
      on: true,
      lumens: LAMP_LUMENS[kind],
      preset: 'warm',
      kelvin: PRESET_KELVIN.warm,
    };
  };
  rooms.forEach((room, k) => {
    const { rect } = room;
    lamp(
      `ref-lamp-c${k + 1}`,
      'ceiling',
      room,
      (rect.minX + rect.maxX) / 2,
      CEILING - 30,
      (rect.minY + rect.maxY) / 2,
    );
    if (k % 2 === 0) lamp(`ref-lamp-f${k + 1}`, 'floor', room, rect.minX + 300, 0, rect.minY + 300);
  });

  // Objects: spread evenly over the rooms on a jittered grid of slots.
  const library = libraryItems();
  const perRoom = Math.ceil(objectCount / Math.max(1, rooms.length));
  const slotCols = 6;
  const slotRows = Math.ceil(perRoom / slotCols);
  const kinds = [
    'ref-lib-chair',
    'ref-lib-chair',
    'ref-lib-chair',
    'ref-lib-stool',
    'ref-lib-table',
    'ref-lib-sofa',
  ];
  for (let n = 0; n < objectCount && rooms.length > 0; n++) {
    const room = rooms[n % rooms.length]!;
    const slot = Math.floor(n / rooms.length);
    const sx = slot % slotCols;
    const sy = Math.floor(slot / slotCols);
    const { rect } = room;
    const cw = (rect.maxX - rect.minX) / slotCols;
    const cd = (rect.maxY - rect.minY) / slotRows;
    const x = Math.round(rect.minX + cw * (sx + 0.5) + (r() - 0.5) * cw * 0.2);
    const z = Math.round(rect.minY + cd * (sy + 0.5) + (r() - 0.5) * cd * 0.2);
    const objectId = `ref-obj-${n}`;
    const fromLibrary = n % 3 !== 2;
    const item = fromLibrary ? library.find((l) => l.id === kinds[n % kinds.length])! : null;
    const made = item ? { name: item.name, parts: item.parts } : oneOff(r, n);
    const partIds: Id[] = [];
    made.parts.forEach((t, pi) => {
      const pid = `${objectId}-p${pi}`;
      partIds.push(pid);
      project.parts[pid] = { ...structuredClone(t), id: pid, objectId };
    });
    const object: SceneObject = {
      id: objectId,
      name: made.name,
      roomId: room.roomId,
      variantId: room.variantId,
      kind: 'furniture',
      position: { x, y: 0, z },
      rotation: { x: 0, y: [0, 90, 180, 270][Math.floor(r() * 4)]!, z: 0 },
      partIds,
      includeInPlanExport: true,
      locked: false,
      hidden: false,
      ...(item ? { libraryItemId: item.id, linkMode: 'linked' as const } : {}),
    };
    project.objects[objectId] = object;
  }

  // History: object moves of 10 mm along x that end in the stored positions.
  const objectIds = Object.keys(project.objects);
  const moves = new Map<Id, number>();
  for (let s = 0; s < historyCount && objectIds.length; s++) {
    const oid = objectIds[s % objectIds.length]!;
    moves.set(oid, (moves.get(oid) ?? 0) + 1);
  }
  const done = new Map<Id, number>();
  const entries: HistoryEntry[] = [];
  for (let s = 0; s < historyCount && objectIds.length; s++) {
    const oid = objectIds[s % objectIds.length]!;
    const k = done.get(oid) ?? 0;
    done.set(oid, k + 1);
    const finalX = project.objects[oid]!.position.x;
    const before = finalX - 10 * (moves.get(oid)! - k);
    const after = before + 10;
    const path = ['objects', oid, 'position', 'x'];
    entries.push({
      projectId: id,
      seq: s + 1,
      at: new Date(BASE_TIME + s * 1000).toISOString(),
      label: 'Move object',
      targetKind: 'object',
      targetId: oid,
      targetName: project.objects[oid]!.name,
      field: 'position.x',
      before,
      after,
      patches: [{ op: 'replace', path, value: after }],
      inverse: [{ op: 'replace', path, value: before }],
    });
  }

  const materials = PALETTE.map(([name, hex], i) => createColorMaterial(matId(i), name, hex, 0.6));
  return { project, entries, cursor: entries.length, library, materials };
}
