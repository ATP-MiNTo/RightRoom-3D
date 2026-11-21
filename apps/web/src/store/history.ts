import type { Patch } from 'immer';
import { orthoIntersectionArea } from '@rp/geometry';
import { hasOpacity, openingOpacity } from '@rp/schema';
import type {
  HistoryEntry,
  HistoryTargetKind,
  Id,
  LightSource,
  Opening,
  Part,
  Project,
  Wall,
} from '@rp/schema';
import { objectSize } from '../objects/partBox';
import type { Derived } from './derived';
import { graphOf, topologyFor } from './graph';
import { LIGHT_KIND_LABEL } from '../lights/kinds';
import { OPENING_KIND_LABEL } from './openingKinds';
import { roomNamesOnFaces } from './wallRooms';

export const HISTORY_CAP = 5000;

interface Log {
  entries: readonly HistoryEntry[];
}

/** The entry with this seq, or undefined when it was never kept or the cap trimmed it. */
export function findEntry(h: Log, seq: number): HistoryEntry | undefined {
  const first = h.entries[0];
  if (!first) return undefined;
  const guess = h.entries[seq - first.seq];
  return guess?.seq === seq ? guess : h.entries.find((e) => e.seq === seq);
}

/** True when undo can run: the entry that undoes the cursor step is still kept. */
export const canUndoAt = (h: Log & { cursor: number }): boolean =>
  h.cursor > 0 && findEntry(h, h.cursor) !== undefined;

/** Label prefixes of the entries that Revert and Restore record. */
export const REVERT_PREFIX = 'Revert: ';
export const RESTORE_PREFIX = 'Restore to: ';

type Seg = string | number;

/**
 * The part of a patch path that two changes are compared on. Array indices shift when items are
 * added or removed, so a path is cut at its first array index and compares as the whole array.
 */
function conflictPath(path: readonly Seg[]): readonly Seg[] {
  const i = path.findIndex((s) => typeof s === 'number');
  return i === -1 ? path : path.slice(0, i);
}

interface TrieNode {
  kids: Map<Seg, TrieNode>;
  /** Lowest seq of a path that ends here; Infinity when none. */
  end: number;
  /** Lowest seq of a path that ends here or below. */
  sub: number;
}

const trieNode = (): TrieNode => ({ kids: new Map(), end: Infinity, sub: Infinity });

/** Patch paths with the seq of the entry that wrote them, for prefix checks in either direction. */
class PathTrie {
  private root = trieNode();

  add(path: readonly Seg[], seq: number): void {
    let node = this.root;
    node.sub = Math.min(node.sub, seq);
    for (const seg of conflictPath(path)) {
      let next = node.kids.get(seg);
      if (!next) node.kids.set(seg, (next = trieNode()));
      node = next;
      node.sub = Math.min(node.sub, seq);
    }
    node.end = Math.min(node.end, seq);
  }

  /** Lowest seq of a stored path that is a prefix of `path` or has it as a prefix; Infinity if none. */
  hit(path: readonly Seg[]): number {
    let node = this.root;
    let best = node.end;
    for (const seg of conflictPath(path)) {
      const next = node.kids.get(seg);
      if (!next) return best;
      node = next;
      best = Math.min(best, node.end);
    }
    return Math.min(best, node.sub);
  }
}

/**
 * The first entry after `seq`, up to the cursor, that touches data the entry `seq` changed: one of
 * its patch paths is a prefix of, or has as prefix, one of the inverse paths of `seq`. Reverting
 * `seq` is safe only when there is none. Entries above the cursor (the redo branch) do not count.
 * Undefined also when `seq` itself is not kept.
 */
export function revertBlocker(
  entries: readonly HistoryEntry[],
  seq: number,
  cursor: number,
): HistoryEntry | undefined {
  const log = { entries };
  const target = findEntry(log, seq);
  if (!target || seq > cursor) return undefined;
  const reverted = new PathTrie();
  for (const p of target.inverse) reverted.add(p.path, seq);
  for (let s = seq + 1; s <= cursor; s++) {
    const later = findEntry(log, s);
    if (later?.patches.some((p) => reverted.hit(p.path) !== Infinity)) return later;
  }
  return undefined;
}

/**
 * `revertBlocker` for every kept entry from the cursor down to `downTo`, in one pass from the
 * newest: each entry is checked against a trie of the later entries' paths, then added to it.
 * Returns the seq of the first blocking entry for each blocked seq.
 */
export function revertBlockers(
  entries: readonly HistoryEntry[],
  cursor: number,
  downTo: number,
): Map<number, number> {
  const log = { entries };
  const blocked = new Map<number, number>();
  const later = new PathTrie();
  for (let s = cursor; s >= Math.max(1, downTo); s--) {
    const entry = findEntry(log, s);
    if (!entry) break;
    let first = Infinity;
    for (const p of entry.inverse) first = Math.min(first, later.hit(p.path));
    if (first !== Infinity) blocked.set(s, first);
    for (const p of entry.patches) later.add(p.path, s);
  }
  return blocked;
}

const KIND_BY_TABLE: Record<string, HistoryTargetKind> = {
  objects: 'object',
  parts: 'part',
  walls: 'wall',
  openings: 'opening',
  ceilings: 'ceiling',
  rooms: 'room',
  nodes: 'node',
  lights: 'light',
};

/** The patch the entry is described by: the most user-facing entity touched. */
const PRIORITY = ['walls', 'openings', 'objects', 'lights', 'parts', 'ceilings', 'nodes', 'rooms'];
function primaryPatch(patches: readonly Patch[]): Patch | undefined {
  let best: Patch | undefined;
  let rank = Infinity;
  for (const p of patches) {
    const r = PRIORITY.indexOf(String(p.path[0]));
    if (r !== -1 && r < rank) {
      best = p;
      rank = r;
    }
  }
  return best ?? patches[0];
}

const valueAtPath = (patches: readonly Patch[], path: (string | number)[]): unknown => {
  const hit = patches.find(
    (p) => p.path.length === path.length && p.path.every((s, i) => s === path[i]),
  );
  return hit?.value ?? null;
};

/** The project on both sides of a commit, with the derived state that names walls and ceilings. */
export interface DescribeContext {
  before: Project;
  after: Project;
  derivedBefore?: Derived;
  derivedAfter?: Derived;
  /** The device's length mode at the commit; wall lengths are recorded in it. */
  lengthMode?: 'inner' | 'centre';
}

interface Target {
  targetKind: HistoryTargetKind;
  targetId: Id;
  targetName: string;
  field: string | null;
  lengthMode?: 'centre';
  before: unknown;
  after: unknown;
}

/** The name a wall goes by: "Wall", plus the rooms on its faces when known. */
export function wallName(p: Project, derived: Derived | undefined, wallId: Id): string {
  if (!derived) return 'Wall';
  const names = [...new Set(roomNamesOnFaces(p, derived, wallId))]
    .filter((n): n is string => n !== null)
    .map((n) => n || 'Unnamed room');
  return names.length ? `Wall (${names.join(' | ')})` : 'Wall';
}

function ceilingName(p: Project, derived: Derived | undefined, id: Id): string {
  const polygon = p.ceilings[id]?.polygon;
  if (!polygon || !derived) return 'Ceiling';
  const covering = Object.values(p.rooms).filter((r) => {
    const inner = derived.rooms[r.id]?.inner;
    return inner !== undefined && orthoIntersectionArea(polygon, inner) > 0;
  });
  return covering.length === 1 ? `Ceiling (${covering[0]!.name || 'Unnamed room'})` : 'Ceiling';
}

const eq = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const idsAt = (patches: readonly Patch[], table: string): Id[] => [
  ...new Set(
    patches.filter((p) => p.path[0] === table && p.path.length >= 2).map((p) => String(p.path[1])),
  ),
];

/** True when the patch list adds or removes the whole entity. */
function wholeChange(patches: readonly Patch[], table: string, id: Id): 'add' | 'remove' | null {
  const hit = patches.find((p) => p.path.length === 2 && p.path[0] === table && p.path[1] === id);
  return hit && hit.op !== 'replace' ? hit.op : null;
}

const WALL_KEYS: [string, (w: Wall) => unknown][] = [
  ['thickness', (w) => w.thickness],
  ['grow', (w) => w.grow],
  ...(['left', 'right'] as const).flatMap((side) =>
    (['skirting', 'crown'] as const).flatMap((kind) =>
      (['height', 'depth'] as const).map((dim): [string, (w: Wall) => unknown] => [
        `faces.${side}.${kind}.${dim}`,
        (w) => w.faces[side][kind]?.[dim],
      ]),
    ),
  ),
];

const OPENING_KEYS: [string, (o: Opening) => unknown][] = [
  ['kind', (o) => o.kind],
  ['width', (o) => o.width],
  ['height', (o) => o.height],
  ['sill', (o) => o.sill],
  ['offset', (o) => o.offset],
  ['frameWidth', (o) => o.frame.width],
  ['frameDepth', (o) => o.frame.depth],
  ['swing', (o) => o.swing],
  ['hinge', (o) => o.hinge],
  ['activeLeaf', (o) => o.activeLeaf],
  ['leafSplit', (o) => o.leafSplit],
  ['panels', (o) => o.panels],
  ['fixedPanel', (o) => o.fixedPanel],
  ['opacity', (o) => (hasOpacity(o.kind) ? openingOpacity(o) : undefined)],
];

/** Compares two entities through a fixed list of fields; the first that differs wins. */
function firstDiff<T>(
  a: T,
  b: T,
  keys: readonly [string, (x: T) => unknown][],
): { field: string; before: unknown; after: unknown } | null {
  for (const [field, get] of keys) {
    const x = get(a) ?? null;
    const y = get(b) ?? null;
    if (!eq(x, y)) return { field, before: x, after: y };
  }
  return null;
}

/** Add or delete of a whole entity: the value is kept on the side that has it. */
function wholeTarget(
  kind: HistoryTargetKind,
  id: Id,
  name: string,
  op: 'add' | 'remove',
  patches: readonly Patch[],
  inverse: readonly Patch[],
): Target {
  const path = [kind === 'object' ? 'objects' : kind === 'ceiling' ? 'ceilings' : `${kind}s`, id];
  return {
    targetKind: kind,
    targetId: id,
    targetName: name,
    field: null,
    before: op === 'add' ? null : valueAtPath(inverse, path),
    after: op === 'add' ? valueAtPath(patches, path) : null,
  };
}

function wallTarget(patches: Patch[], inverse: Patch[], c: DescribeContext): Target | null {
  for (const id of idsAt(patches, 'walls')) {
    const op = wholeChange(patches, 'walls', id);
    if (op) {
      const [p, d] = op === 'add' ? [c.after, c.derivedAfter] : [c.before, c.derivedBefore];
      return wholeTarget('wall', id, wallName(p, d, id), op, patches, inverse);
    }
    const a = c.before.walls[id];
    const b = c.after.walls[id];
    const diff = a && b && firstDiff(a, b, WALL_KEYS);
    if (diff) {
      const name = wallName(c.after, c.derivedAfter, id);
      return { targetKind: 'wall', targetId: id, targetName: name, ...diff };
    }
  }
  return null;
}

const centre = (p: Project, w: Wall) => {
  const a = p.nodes[w.startNodeId]!.pos;
  const b = p.nodes[w.endNodeId]!.pos;
  return { len: Math.hypot(b.x - a.x, b.y - a.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
};

/** Walls whose end nodes moved: the one whose length changed most, or a plain move. */
function movedWallTarget(patches: Patch[], c: DescribeContext): Target | null {
  const moved = new Set(
    idsAt(patches, 'nodes').filter((id) => c.before.nodes[id] && c.after.nodes[id]),
  );
  if (moved.size === 0) return null;
  // Walls on the moved nodes, from the memoised topology rather than a scan of every wall.
  const topo = topologyFor(graphOf(c.after));
  const wallIds = new Set([...moved].flatMap((n) => topo.get(n) ?? []));
  const walls = [...wallIds].filter((id) => c.before.walls[id]).map((id) => c.after.walls[id]!);
  if (walls.length === 0) return null;
  // The panel shows and takes the inner-face length of the wall in a room, or its centre-line
  // length in centre mode. Derived already holds each room's inner edges, so read them from
  // there instead of detecting rooms again.
  const centreMode = c.lengthMode === 'centre';
  const centreLengths = (w: Wall): [number, number] => [
    Math.round(centre(c.before, c.before.walls[w.id]!).len),
    Math.round(centre(c.after, w).len),
  ];
  const lengths = (w: Wall): [number, number] => {
    if (centreMode) return centreLengths(w);
    const faces = c.derivedBefore?.faceRooms.get(w.id);
    const roomId = [faces?.left, faces?.right].filter((r): r is Id => !!r).sort()[0];
    const was = roomId ? innerEdgeLength(c.derivedBefore, roomId, w.id) : null;
    const now = roomId ? innerEdgeLength(c.derivedAfter, roomId, w.id) : null;
    if (was !== null && now !== null) return [was, now];
    return centreLengths(w);
  };
  let best: { w: Wall; was: number; now: number } | null = null;
  for (const w of walls) {
    const [was, now] = lengths(w);
    if (!best || Math.abs(now - was) > Math.abs(best.now - best.was)) best = { w, was, now };
  }
  const name = wallName(c.after, c.derivedAfter, best!.w.id);
  const base = { targetKind: 'wall' as const, targetId: best!.w.id, targetName: name };
  if (best!.was !== best!.now) {
    return {
      ...base,
      field: 'length',
      ...(centreMode ? { lengthMode: 'centre' as const } : {}),
      before: best!.was,
      after: best!.now,
    };
  }
  const first = walls[0]!;
  return {
    targetKind: 'wall',
    targetId: first.id,
    targetName: wallName(c.after, c.derivedAfter, first.id),
    field: 'position',
    before: roundPoint(centre(c.before, c.before.walls[first.id]!).mid),
    after: roundPoint(centre(c.after, first).mid),
  };
}

function innerEdgeLength(d: Derived | undefined, roomId: Id, wallId: Id): number | null {
  const edge = d?.rooms[roomId]?.edges.find((e) => e.wallId === wallId);
  return edge ? Math.round(Math.hypot(edge.to.x - edge.from.x, edge.to.y - edge.from.y)) : null;
}

const roundPoint = (v: { x: number; y: number }) => ({ x: Math.round(v.x), y: Math.round(v.y) });

function openingTarget(patches: Patch[], inverse: Patch[], c: DescribeContext): Target | null {
  for (const id of idsAt(patches, 'openings')) {
    const op = wholeChange(patches, 'openings', id);
    const o = c.after.openings[id] ?? c.before.openings[id];
    if (!o) continue;
    const name = OPENING_KIND_LABEL[o.kind];
    if (op) return wholeTarget('opening', id, name, op, patches, inverse);
    const diff = firstDiff(c.before.openings[id]!, c.after.openings[id]!, OPENING_KEYS);
    if (diff) return { targetKind: 'opening', targetId: id, targetName: name, ...diff };
  }
  return null;
}

const partsOfObject = (p: Project, id: Id): Part[] =>
  (p.objects[id]?.partIds ?? []).map((pid) => p.parts[pid]).filter((x): x is Part => !!x);

function objectDiff(c: DescribeContext, id: Id) {
  const a = c.before.objects[id];
  const b = c.after.objects[id];
  if (!a || !b) return null;
  // Rotation is checked before position, so rotating several objects about their centre reads as
  // a rotation of the first, not as a move.
  for (const axis of ['y', 'x', 'z'] as const) {
    if (a.rotation[axis] !== b.rotation[axis]) {
      return { field: `rotation.${axis}`, before: a.rotation[axis], after: b.rotation[axis] };
    }
  }
  if (a.position.x !== b.position.x || a.position.z !== b.position.z) {
    return { field: 'position', before: { ...a.position }, after: { ...b.position } };
  }
  if (a.position.y !== b.position.y) {
    return { field: 'position.y', before: a.position.y, after: b.position.y };
  }
  if (a.name !== b.name) return { field: 'name', before: a.name, after: b.name };
  const sa = objectSize(partsOfObject(c.before, id));
  const sb = objectSize(partsOfObject(c.after, id));
  for (const [field, key] of [
    ['width', 'w'],
    ['depth', 'd'],
    ['height', 'h'],
  ] as const) {
    if (sa[key] !== sb[key]) return { field, before: sa[key], after: sb[key] };
  }
  if (a.locked !== b.locked) return { field: 'locked', before: a.locked, after: b.locked };
  if (a.hidden !== b.hidden) return { field: 'hidden', before: a.hidden, after: b.hidden };
  return null;
}

function objectTarget(patches: Patch[], inverse: Patch[], c: DescribeContext): Target | null {
  const ids = [
    ...idsAt(patches, 'objects'),
    ...idsAt(patches, 'parts').flatMap((pid) => {
      const owner = c.after.parts[pid]?.objectId ?? c.before.parts[pid]?.objectId;
      return owner ? [owner] : [];
    }),
  ];
  for (const id of new Set(ids)) {
    const op = wholeChange(patches, 'objects', id);
    const o = c.after.objects[id] ?? c.before.objects[id];
    if (!o) continue;
    if (op) return wholeTarget('object', id, o.name, op, patches, inverse);
    const diff = objectDiff(c, id);
    if (diff) return { targetKind: 'object', targetId: id, targetName: o.name, ...diff };
  }
  return null;
}

const LIGHT_KEYS: [string, (l: LightSource) => unknown][] = [
  ['position.y', (l) => l.position.y],
  ['rotation.y', (l) => l.yaw],
  ['length', (l) => l.length],
  ['on', (l) => l.on],
  ['preset', (l) => l.preset],
  ['kelvin', (l) => l.kelvin],
  ['lumens', (l) => l.lumens],
  ['beamAngle', (l) => l.beamAngle],
  ['tilt', (l) => l.tilt],
];

/** A lamp edit: a move first, then the first of height, swivel, strip length, power, colour, brightness, beam, tilt. */
function lightTarget(patches: Patch[], inverse: Patch[], c: DescribeContext): Target | null {
  for (const id of idsAt(patches, 'lights')) {
    const op = wholeChange(patches, 'lights', id);
    const l = c.after.lights[id] ?? c.before.lights[id];
    if (!l) continue;
    const name = LIGHT_KIND_LABEL[l.kind];
    if (op) return wholeTarget('light', id, name, op, patches, inverse);
    const a = c.before.lights[id]!;
    const b = c.after.lights[id]!;
    if (a.position.x !== b.position.x || a.position.z !== b.position.z) {
      return {
        targetKind: 'light',
        targetId: id,
        targetName: name,
        field: 'position',
        before: { ...a.position },
        after: { ...b.position },
      };
    }
    const diff = firstDiff(a, b, LIGHT_KEYS);
    if (diff) return { targetKind: 'light', targetId: id, targetName: name, ...diff };
  }
  return null;
}

const flatHeight = (p: Project, id: Id): number | null => {
  const shape = p.ceilings[id]?.shape;
  return shape?.kind === 'flat' ? shape.height : null;
};

function ceilingTarget(patches: Patch[], inverse: Patch[], c: DescribeContext): Target | null {
  const ids = idsAt(patches, 'ceilings');
  for (const id of ids) {
    const a = c.before.ceilings[id];
    const b = c.after.ceilings[id];
    if (a && b && !eq(a.shape, b.shape)) {
      return {
        targetKind: 'ceiling',
        targetId: id,
        targetName: ceilingName(c.after, c.derivedAfter, id),
        field: 'height',
        before: flatHeight(c.before, id),
        after: flatHeight(c.after, id),
      };
    }
  }
  for (const id of ids) {
    const op = wholeChange(patches, 'ceilings', id);
    if (!op) continue;
    const [p, d] = op === 'add' ? [c.after, c.derivedAfter] : [c.before, c.derivedBefore];
    return wholeTarget('ceiling', id, ceilingName(p, d, id), op, patches, inverse);
  }
  return null;
}

/**
 * A design (variant) edit, recorded on its room as field `design` with design names: an add, a
 * duplicate or a switch goes from the old active design to the new one, a delete from the deleted
 * design to the one left active, and a rename from the old name to the new one. Rooms that appear
 * or vanish with the edit (a wall change) are left to the other targets.
 */
function variantTarget(patches: Patch[], c: DescribeContext): Target | null {
  const nameIn = (p: Project, id: Id | undefined): string | null =>
    (id !== undefined && p.variants[id]?.name) || null;
  const touched = new Map<Id, { removed?: Id; renamed?: Id }>();
  for (const id of idsAt(patches, 'variants')) {
    const a = c.before.variants[id];
    const b = c.after.variants[id];
    const v = b ?? a;
    if (!v) continue;
    const op = wholeChange(patches, 'variants', id);
    if (op === 'remove') touched.set(v.roomId, { ...touched.get(v.roomId), removed: id });
    else if (op === 'add') touched.set(v.roomId, { ...touched.get(v.roomId) });
    else if (a && b && a.name !== b.name)
      touched.set(v.roomId, { ...touched.get(v.roomId), renamed: id });
  }
  for (const id of idsAt(patches, 'rooms')) {
    const a = c.before.rooms[id];
    const b = c.after.rooms[id];
    if (a && b && a.activeVariantId !== b.activeVariantId && !touched.has(id)) touched.set(id, {});
  }
  for (const [roomId, t] of touched) {
    const a = c.before.rooms[roomId];
    const b = c.after.rooms[roomId];
    if (!a || !b) continue;
    const base = { targetKind: 'room' as const, targetId: roomId, targetName: b.name };
    if (t.renamed) {
      const before = nameIn(c.before, t.renamed);
      const after = nameIn(c.after, t.renamed);
      return { ...base, field: 'design', before, after };
    }
    const before = t.removed ? nameIn(c.before, t.removed) : nameIn(c.before, a.activeVariantId);
    return { ...base, field: 'design', before, after: nameIn(c.after, b.activeVariantId) };
  }
  return null;
}

function roomTarget(patches: Patch[], c: DescribeContext): Target | null {
  for (const id of idsAt(patches, 'rooms')) {
    const a = c.before.rooms[id];
    const b = c.after.rooms[id];
    if (a && b && a.name !== b.name) {
      return {
        targetKind: 'room',
        targetId: id,
        targetName: b.name,
        field: 'name',
        before: a.name,
        after: b.name,
      };
    }
  }
  return null;
}

/**
 * Describes a commit by the thing the user changed: the entity, the field, the values before and
 * after, and the entity's name at that moment. Falls back to the first patch.
 */
export function describeEntry(
  projectId: Id,
  seq: number,
  label: string,
  patches: Patch[],
  inverse: Patch[],
  ctx: DescribeContext,
): HistoryEntry {
  const smart =
    wallTarget(patches, inverse, ctx) ??
    movedWallTarget(patches, ctx) ??
    openingTarget(patches, inverse, ctx) ??
    variantTarget(patches, ctx) ??
    objectTarget(patches, inverse, ctx) ??
    lightTarget(patches, inverse, ctx) ??
    ceilingTarget(patches, inverse, ctx) ??
    roomTarget(patches, ctx);
  if (smart) {
    return {
      projectId,
      seq,
      at: new Date().toISOString(),
      label,
      ...smart,
      patches,
      inverse,
    };
  }
  const first = primaryPatch(patches);
  const table = first?.path[0] as string | undefined;
  const targetKind = (table && KIND_BY_TABLE[table]) || 'project';
  // site and environment are project-level values, not entities: the path after the table is the field
  const projectLevel = table === 'site' || table === 'environment';
  const targetId = first && first.path.length > 1 && !projectLevel ? String(first.path[1]) : null;
  const field =
    first && first.path.length > 2 - (projectLevel ? 1 : 0)
      ? first.path.slice(projectLevel ? 1 : 2).join('.')
      : null;
  return {
    projectId,
    seq,
    at: new Date().toISOString(),
    label,
    targetKind,
    targetId,
    field,
    before: first ? valueAtPath(inverse, first.path) : null,
    after: first?.value ?? null,
    patches,
    inverse,
  };
}
