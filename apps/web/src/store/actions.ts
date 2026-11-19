import { current, produce, type Draft } from 'immer';
import {
  MIN_WALL_LENGTH,
  applyNewSection,
  checkMove,
  setCentreLength,
  fitTypedLoop,
  orthoIntersectAll,
  totalArea,
  detectRooms,
  growSideOf,
  lineBlocker,
  moveWallPerpendicular,
  oneSidedThickness,
  offsetFromLeftGap,
  offsetFromRightGap,
  openingBounds,
  setInnerLength,
  type MoveResult,
} from '@rp/geometry';
import {
  newId,
  faceKey,
  hasOpacity,
  KIND_FIELDS,
  MAX_LEAF_SPLIT,
  MAX_OPACITY,
  MIN_LEAF_SPLIT,
  MIN_OPACITY,
  openingActiveLeaf,
  openingFixedPanel,
  openingHinge,
  openingLeafSplit,
  openingPanels,
  type GrowSide,
  type Id,
  type Opening,
  type OpeningKind,
  type Project,
  type Vec2,
  type Wall,
  type WallFace,
} from '@rp/schema';
import { formatLength, roundMm } from '@rp/units';
import { ceilingHeightError } from './ceilingHeight';
import { graphOf, topologyFor } from './graph';
import { useProjectStore } from './projectStore';
import { roomsAtRisk, type RoomLoss } from './reconcile';
import { roomBaseHeight } from './roomCeilings';
import { useUiStore } from './uiStore';
import { wallPhrase } from './wallRooms';

export const DEFAULT_SKIRTING = { height: 80, depth: 15 };
export const DEFAULT_CROWN = { height: 60, depth: 20 };

export type TrimKind = 'skirting' | 'crown';
/** Allowed sizes in mm per trim kind: [min, max] for each dimension. */
export const TRIM_RANGES: Record<TrimKind, Record<'height' | 'depth', [number, number]>> = {
  skirting: { height: [10, 300], depth: [1, 50] },
  crown: { height: [10, 300], depth: [1, 100] },
};

const state = () => useProjectStore.getState();
const fail = (message: string): false => {
  useUiStore.getState().setMessage(message);
  return false;
};

function levelIdOf(p: Project): Id {
  return Object.keys(p.levels)[0]!;
}

const onSegmentInterior = (a: Vec2, b: Vec2, p: Vec2): number | null => {
  if (a.x === b.x && p.x === a.x) {
    const u = (p.y - a.y) * Math.sign(b.y - a.y);
    return u >= MIN_WALL_LENGTH && u <= Math.abs(b.y - a.y) - MIN_WALL_LENGTH ? u : null;
  }
  if (a.y === b.y && p.y === a.y) {
    const u = (p.x - a.x) * Math.sign(b.x - a.x);
    return u >= MIN_WALL_LENGTH && u <= Math.abs(b.x - a.x) - MIN_WALL_LENGTH ? u : null;
  }
  return null;
};

/** Finds or creates the node at `p`, splitting a wall when `p` lies inside one. */
function nodeAt(draft: Draft<Project>, p: Vec2): Id {
  for (const n of Object.values(draft.nodes)) if (n.pos.x === p.x && n.pos.y === p.y) return n.id;
  const levelId = levelIdOf(draft);
  const nodeId = newId();
  for (const w of Object.values(draft.walls)) {
    const a = draft.nodes[w.startNodeId]!.pos;
    const b = draft.nodes[w.endNodeId]!.pos;
    const u = onSegmentInterior(a, b, p);
    if (u === null) continue;
    draft.nodes[nodeId] = { id: nodeId, levelId, pos: { x: p.x, y: p.y } };
    const tailId = newId();
    draft.walls[tailId] = {
      id: tailId,
      levelId,
      startNodeId: nodeId,
      endNodeId: w.endNodeId,
      thickness: w.thickness,
      faces: JSON.parse(JSON.stringify(w.faces)) as Wall['faces'],
      ...(w.grow ? { grow: w.grow } : {}),
    };
    w.endNodeId = nodeId;
    // The new piece looks into the same rooms, so it takes the face materials of the old one.
    for (const v of Object.values(draft.variants)) {
      for (const side of ['left', 'right'] as const) {
        const material = v.faceMaterials[faceKey(w.id, side)];
        if (material) v.faceMaterials[faceKey(tailId, side)] = material;
      }
    }
    // Openings follow the part of the wall they sit on; one that straddles the cut is removed.
    for (const o of Object.values(draft.openings)) {
      if (o.wallId !== w.id) continue;
      if (o.offset >= u) {
        o.wallId = tailId;
        o.offset -= u;
      } else if (o.offset + o.width > u) {
        delete draft.openings[o.id];
      }
    }
    return nodeId;
  }
  draft.nodes[nodeId] = { id: nodeId, levelId, pos: { x: p.x, y: p.y } };
  return nodeId;
}

const defaultFaces = (): Wall['faces'] => ({
  left: { skirting: { ...DEFAULT_SKIRTING } },
  right: { skirting: { ...DEFAULT_SKIRTING } },
});

/** True when exactly one wall ends at the node at `p`, so the node can slide along that wall. */
export function canRetarget(p: Vec2): boolean {
  const g = graphOf(state().project);
  const id = Object.keys(g.nodes).find((n) => g.nodes[n]!.x === p.x && g.nodes[n]!.y === p.y);
  return id !== undefined && (topologyFor(g).get(id) ?? []).length === 1;
}

/**
 * Adds one axis-aligned wall; returns false (with a message) if it is not valid. `retarget` moves
 * the end node of the wall just drawn to its true place in the same commit (see `canRetarget`).
 */
export function drawWall(
  from: Vec2,
  to: Vec2,
  thickness: number,
  retarget?: { from: Vec2; to: Vec2 },
): boolean {
  const a = { x: roundMm(from.x), y: roundMm(from.y) };
  const b = { x: roundMm(to.x), y: roundMm(to.y) };
  if (a.x !== b.x && a.y !== b.y) return fail('Walls must run along the grid axes');
  if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < MIN_WALL_LENGTH)
    return fail('That wall is too short');
  if (thickness % 2 !== 0 || thickness < 20)
    return fail('Wall thickness must be an even number of mm, at least 20');
  return state().commit(
    'Draw wall',
    (draft) => {
      if (retarget) {
        const node = Object.values(draft.nodes).find(
          (n) => n.pos.x === retarget.from.x && n.pos.y === retarget.from.y,
        );
        if (node) node.pos = { x: roundMm(retarget.to.x), y: roundMm(retarget.to.y) };
      }
      const startId = nodeAt(draft, a);
      const endId = nodeAt(draft, b);
      if (startId === endId) return;
      const exists = Object.values(draft.walls).some(
        (w) =>
          (w.startNodeId === startId && w.endNodeId === endId) ||
          (w.startNodeId === endId && w.endNodeId === startId),
      );
      if (exists) return;
      const id = newId();
      draft.walls[id] = {
        id,
        levelId: levelIdOf(draft),
        startNodeId: startId,
        endNodeId: endId,
        thickness,
        faces: defaultFaces(),
      };
    },
    { structural: true },
  );
}

function applyMove(
  label: string,
  result: MoveResult,
  alsoChange?: (draft: Draft<Project>) => void,
): boolean {
  if ('error' in result) return fail(result.error);
  if (Object.keys(result.moved).length === 0) return false;
  return state().commit(
    label,
    (draft) => {
      alsoChange?.(draft);
      const before = Object.fromEntries(
        Object.keys(result.moved).map((id) => [id, { ...draft.nodes[id]!.pos }]),
      );
      for (const [id, pos] of Object.entries(result.moved))
        draft.nodes[id]!.pos = { x: roundMm(pos.x), y: roundMm(pos.y) };
      reanchorOpenings(draft, before);
    },
    { structural: true },
  );
}

/**
 * Openings are measured from the wall's start node. After nodes move, an opening keeps its place
 * in the plan by following the shift of the start node along the wall, and is removed when it
 * no longer fits inside the wall.
 */
function reanchorOpenings(draft: Draft<Project>, before: Record<Id, Vec2>): void {
  const shifts = new Map<Id, { shift: number; length: number }>();
  for (const w of Object.values(draft.walls)) {
    const oldA = before[w.startNodeId];
    const oldB = before[w.endNodeId];
    if (!oldA && !oldB) continue;
    const a = draft.nodes[w.startNodeId]!.pos;
    const b = draft.nodes[w.endNodeId]!.pos;
    const was = {
      a: oldA ?? a,
      b: oldB ?? b,
    };
    const dx = Math.sign(was.b.x - was.a.x);
    const dy = Math.sign(was.b.y - was.a.y);
    shifts.set(w.id, {
      shift: (a.x - was.a.x) * dx + (a.y - was.a.y) * dy,
      length: Math.abs(b.x - a.x) + Math.abs(b.y - a.y),
    });
  }
  for (const o of Object.values(draft.openings)) {
    const moved = shifts.get(o.wallId);
    if (!moved) continue;
    const offset = o.offset - moved.shift;
    if (offset < 0 || offset + o.width > moved.length) delete draft.openings[o.id];
    else o.offset = offset;
  }
}

/** Rooms that contain `wallId`, in stable order. */
export function roomsOfWall(p: Project, wallId: Id): Id[] {
  return Object.values(p.rooms)
    .filter((r) => r.wallIds.includes(wallId))
    .map((r) => r.id)
    .sort();
}

/** The typed length is the room-side face, as measured with a tape. */
export function setWallInnerLength(wallId: Id, roomId: Id, innerLen: number): boolean {
  const p = state().project;
  const room = p.rooms[roomId];
  if (!room) return fail('Unknown room');
  const g = graphOf(p);
  const key = [...room.wallIds].sort().join('|');
  const detected = detectRooms(g).find((d) => d.key === key);
  if (!detected) return fail('That room is not closed any more');
  return applyMove('Change wall length', setInnerLength(g, detected, wallId, roundMm(innerLen)));
}

/** One wall of a chain being drawn: where it ran, and the room-side length typed for it, if any. */
export interface TypedChainWall {
  from: Vec2;
  to: Vec2;
  typed: number | null;
}

const UNKEPT = 'The typed lengths could not all be kept, so the walls stay as drawn';

/**
 * Closes a loop of the chain with its last wall, from `last` back to the loop's first node, in one
 * commit. The chain is drawn before its corners are known, so first every typed wall of the loop
 * is fitted to exactly its typed room-side length (`fitTypedLoop`; the untyped walls take up the
 * rest), moving the loop's nodes. `chain` is the loop's walls as they are in the project, `typed`
 * and `thickness` are for those walls and the closing one, and `aligned` is `last` moved onto the
 * closing wall's line. Nothing changes, and the message shows, when the typed lengths cannot all
 * be kept.
 */
export function closeChainLoop(
  chain: readonly TypedChainWall[],
  last: Vec2,
  aligned: Vec2,
  typed: readonly (number | null)[],
  thickness: readonly number[],
): boolean {
  const p = state().project;
  const g = graphOf(p);
  const nodeAtPos = new Map<string, Id>();
  for (const [id, pos] of Object.entries(g.nodes)) nodeAtPos.set(`${pos.x},${pos.y}`, id);
  const ids = [...chain.map((w) => w.from), last].map((q) => nodeAtPos.get(`${q.x},${q.y}`));
  const nodeIds = ids.filter((id): id is Id => id !== undefined);
  // The chain may predate an undo or an edit; only fit walls that are still there.
  if (nodeIds.length !== ids.length) return false;
  const points = [...chain.map((w) => w.from), aligned];
  const fit = fitTypedLoop(points, typed, thickness);
  if ('error' in fit) return fail(UNKEPT);
  const moved: Record<Id, Vec2> = {};
  nodeIds.forEach((id, i) => {
    const to = fit.points[i]!;
    const was = g.nodes[id]!;
    if (to.x !== was.x || to.y !== was.y) moved[id] = to;
  });
  const checked = checkMove(g, moved);
  if ('error' in checked) return fail(UNKEPT);
  const fitted = Object.keys(moved).length > 0;
  return state().commit(
    fitted ? 'Fit typed lengths' : 'Draw wall',
    (draft) => {
      const before = Object.fromEntries(
        Object.keys(moved).map((id) => [id, { ...draft.nodes[id]!.pos }]),
      );
      for (const [id, pos] of Object.entries(moved)) draft.nodes[id]!.pos = { x: pos.x, y: pos.y };
      reanchorOpenings(draft, before);
      const a = nodeIds[nodeIds.length - 1]!;
      const b = nodeIds[0]!;
      const exists = Object.values(draft.walls).some(
        (w) =>
          (w.startNodeId === a && w.endNodeId === b) || (w.startNodeId === b && w.endNodeId === a),
      );
      if (exists || a === b) return;
      const id = newId();
      draft.walls[id] = {
        id,
        levelId: levelIdOf(draft),
        startNodeId: a,
        endNodeId: b,
        thickness: thickness[thickness.length - 1]!,
        faces: defaultFaces(),
      };
    },
    { structural: true },
  );
}

/** The centre-line length: from node to node, whatever the corners and thicknesses are. */
export function setWallCentreLength(wallId: Id, centreLen: number): boolean {
  const g = graphOf(state().project);
  return applyMove('Change wall length', setCentreLength(g, wallId, roundMm(centreLen)));
}

/** Moves a wall sideways; both rooms on either side resize. */
export function moveWall(wallId: Id, offset: number): boolean {
  return applyMove(
    'Move wall',
    moveWallPerpendicular(graphOf(state().project), wallId, roundMm(offset)),
  );
}

/**
 * Changes a wall's thickness. With grow side "both" only this wall changes and the centre line
 * stays. With "left" or "right" the opposite face stays put: every wall on the same straight line
 * gets the same change and the line shifts half of it towards the growing side, in one commit.
 */
export function setWallThickness(wallId: Id, thickness: number): boolean {
  const t = Math.round(thickness / 2) * 2;
  if (t < 20) return fail('Wall thickness must be at least 20 mm');
  const p = state().project;
  const wall = p.walls[wallId];
  if (!wall) return false;
  const delta = t - wall.thickness;
  if (delta === 0) return false;
  const side = growSideOf(wall, state().derived.roomSides.get(wallId));
  if (side === 'both') {
    return state().commit('Change wall thickness', (d) => void (d.walls[wallId]!.thickness = t), {
      structural: true,
    });
  }

  const g = graphOf(p);
  const derived = state().derived;
  const check = {
    wallId,
    growing: side,
    roomSides: (id: Id) => derived.roomSides.get(id),
    storedGrow: (id: Id) => p.walls[id]?.grow,
  };
  const result = oneSidedThickness(g, { ...check, delta });
  if ('error' in result) {
    if (result.error === 'room') {
      const roomId = derived.faceRooms.get(result.wallId)?.[result.face];
      const name = (roomId && p.rooms[roomId]?.name) || 'an unnamed room';
      const other = lineBlocker(g, { ...check, growing: side === 'left' ? 'right' : 'left' })
        ? ''
        : ' or the other side';
      return fail(`This wall line also borders ${name} on that side. Choose Both sides${other}.`);
    }
    if (result.error === 'too-thin') {
      return fail(
        `Wall thickness must be at least 20 mm on every wall of this line, and ${wallPhrase(
          p,
          derived,
          result.wallId,
        )} would be thinner`,
      );
    }
    return fail(`Cannot grow the wall on that side: ${result.message}`);
  }
  return applyMove('Change wall thickness', result, (draft) => {
    for (const id of result.line) draft.walls[id]!.thickness += delta;
  });
}

/** Picks the side a wall grows on when its thickness changes; null goes back to automatic. */
export function setWallGrow(wallId: Id, side: GrowSide | null): boolean {
  return state().commit('Change wall grow side', (d) => {
    const w = d.walls[wallId];
    if (!w) return;
    if (side) w.grow = side;
    else delete w.grow;
  });
}

export function setWallTrim(
  wallId: Id,
  side: 'left' | 'right',
  kind: 'skirting' | 'crown',
  value: { height: number; depth: number } | null,
): boolean {
  return state().commit(`Change ${kind}`, (d) => {
    const face: Draft<WallFace> = d.walls[wallId]!.faces[side];
    if (value) face[kind] = value;
    else delete face[kind];
  });
}

/**
 * Sets the height or depth of a skirting or crown that is already on this side of the wall. It
 * does nothing when the trim is absent or the value is unchanged, and refuses a value outside
 * `TRIM_RANGES` with a message.
 */
export function setTrimDimension(
  wallId: Id,
  side: 'left' | 'right',
  kind: TrimKind,
  dimension: 'height' | 'depth',
  mm: number,
): boolean {
  const trim = state().project.walls[wallId]?.faces[side][kind];
  if (!trim) return false;
  const [lo, hi] = TRIM_RANGES[kind][dimension];
  if (!Number.isInteger(mm) || mm < lo || mm > hi)
    return fail(`The ${kind} ${dimension} must be from ${formatLength(lo)} to ${formatLength(hi)}`);
  if (trim[dimension] === mm) return false;
  return state().commit(`Change ${kind} ${dimension}`, (d) => {
    d.walls[wallId]!.faces[side][kind]![dimension] = mm;
  });
}

/** What deleting these walls would cost, so the UI can ask first. */
export function previewDeleteWalls(ids: readonly Id[]): RoomLoss[] {
  const p = state().project;
  return roomsAtRisk(produce(p, (d) => removeWalls(d, ids)));
}

function removeWalls(draft: Draft<Project>, ids: readonly Id[]): void {
  const gone = new Set(ids);
  const touched = new Set<Id>();
  for (const id of gone) {
    const w = draft.walls[id];
    if (!w) continue;
    touched.add(w.startNodeId);
    touched.add(w.endNodeId);
    delete draft.walls[id];
  }
  for (const o of Object.values(draft.openings))
    if (gone.has(o.wallId)) delete draft.openings[o.id];
  const used = new Set<Id>();
  for (const w of Object.values(draft.walls)) {
    used.add(w.startNodeId);
    used.add(w.endNodeId);
  }
  for (const n of touched) if (!used.has(n)) delete draft.nodes[n];
}

export function deleteWalls(ids: readonly Id[]): boolean {
  return state().commit('Delete wall', (d) => removeWalls(d, ids), { structural: true });
}

export interface OpeningDefaults {
  width: number;
  height: number;
  sill: number;
}

export const OPENING_DEFAULTS: Record<OpeningKind, OpeningDefaults> = {
  swingDoor: { width: 900, height: 2100, sill: 0 },
  slidingDoor: { width: 1800, height: 2100, sill: 0 },
  doubleDoor: { width: 1600, height: 2100, sill: 0 },
  fixedWindow: { width: 1200, height: 1200, sill: 900 },
  casementWindow: { width: 1000, height: 1200, sill: 900 },
  slidingWindow: { width: 1600, height: 1200, sill: 900 },
};

/**
 * Makes an opening carry exactly the optional fields its kind uses: every field the kind
 * does not use is deleted and every one it lacks gets its default. `swing` is the default
 * for a swing that is missing.
 */
function applyKindFields(o: Opening, swing: 'in' | 'out' = 'in'): void {
  const f = KIND_FIELDS[o.kind];
  if (f.swing) o.swing = o.swing ?? swing;
  else delete o.swing;
  if (f.hinge) o.hinge = openingHinge(o);
  else delete o.hinge;
  if (f.leaves) {
    o.activeLeaf = openingActiveLeaf(o);
    o.leafSplit = openingLeafSplit(o);
  } else {
    delete o.activeLeaf;
    delete o.leafSplit;
  }
  if (f.panels) {
    o.panels = openingPanels(o);
    o.fixedPanel = openingFixedPanel(o);
  } else {
    delete o.panels;
    delete o.fixedPanel;
  }
  if (!hasOpacity(o.kind)) delete o.opacity;
}

export function addOpening(
  wallId: Id,
  centreU: number,
  kind: OpeningKind,
  side: 'left' | 'right',
): Id | null {
  const p = state().project;
  const wall = p.walls[wallId];
  if (!wall) return null;
  const a = p.nodes[wall.startNodeId]!.pos;
  const b = p.nodes[wall.endNodeId]!.pos;
  const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  const def = OPENING_DEFAULTS[kind];
  if (def.width + 2 * 50 > length) {
    fail('That wall is too short for this opening');
    return null;
  }
  const offset = roundMm(Math.min(Math.max(centreU - def.width / 2, 50), length - def.width - 50));
  const id = newId();
  const opening: Opening = {
    id,
    wallId,
    kind,
    offset,
    width: def.width,
    height: def.height,
    sill: def.sill,
    frame: { depth: Math.min(wall.thickness, 100), width: 50 },
  };
  applyKindFields(opening, side === 'left' ? 'in' : 'out');
  state().commit('Add opening', (d) => void (d.openings[id] = opening));
  return id;
}

export function updateOpening(id: Id, patch: Partial<Omit<Opening, 'id' | 'wallId'>>): boolean {
  const p = state().project;
  const o = p.openings[id];
  if (!o) return false;
  const next: Opening = { ...o, ...patch };
  if (patch.kind !== undefined && patch.kind !== o.kind) {
    applyKindFields(next);
  }
  const w = p.walls[o.wallId]!;
  const a = p.nodes[w.startNodeId]!.pos;
  const b = p.nodes[w.endNodeId]!.pos;
  const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  if (next.offset < 0 || next.offset + next.width > length)
    return fail('The opening has to fit inside its wall');
  if (next.width < 100 || next.height < 100) return fail('The opening is too small');
  if (next.leafSplit !== undefined) {
    const n = next.leafSplit;
    if (!Number.isInteger(n) || n < MIN_LEAF_SPLIT || n > MAX_LEAF_SPLIT)
      return fail(
        `Leaf split has to be a whole number from ${MIN_LEAF_SPLIT} to ${MAX_LEAF_SPLIT}`,
      );
  }
  if (next.panels !== undefined && ![2, 3, 4].includes(next.panels))
    return fail('Panels has to be 2, 3 or 4');
  if (next.opacity !== undefined) {
    const n = next.opacity;
    if (!hasOpacity(next.kind)) return fail('Only a window has an opacity');
    if (!Number.isInteger(n) || n < MIN_OPACITY || n > MAX_OPACITY)
      return fail(`Opacity has to be a whole number from ${MIN_OPACITY} to ${MAX_OPACITY}`);
    // clear glass is the default, so it is stored as no field at all
    if (n === MIN_OPACITY) delete next.opacity;
  }
  return state().commit('Edit opening', (d) => void (d.openings[id] = next));
}

/**
 * Moves an opening so the gap on one side is `gap` mm, keeping its width. The gap is measured
 * from the frame edge to the inner face of the nearest crossing wall (or the wall end). One
 * commit; refused when the opening would end up past either face or outside its wall.
 */
export function setOpeningGap(id: Id, side: 'start' | 'end', gap: number): boolean {
  const p = state().project;
  const o = p.openings[id];
  if (!o || !p.walls[o.wallId]) return false;
  const g = graphOf(p);
  const topo = topologyFor(g);
  const offset = roundMm(
    side === 'start'
      ? offsetFromLeftGap(g, topo, o.wallId, gap)
      : offsetFromRightGap(g, topo, o.wallId, gap, o.width),
  );
  const bounds = openingBounds(g, topo, o.wallId);
  if (offset < bounds.start || offset + o.width > bounds.end)
    return fail('That gap would push the opening past a wall face or the wall end');
  return updateOpening(id, { offset });
}

export function deleteOpening(id: Id): boolean {
  return state().commit('Delete opening', (d) => void delete d.openings[id]);
}

/**
 * Adds `polygon` as a flat section: it is cut out of every section it overlaps (a section left in
 * several parts keeps its id on the first and gives the rest new ids), then added with a new id.
 */
function placeSection(draft: Draft<Project>, polygon: Vec2[], height: number): void {
  const existing = Object.values(draft.ceilings).map((c) => ({
    id: c.id,
    polygon: c.polygon.map((p) => ({ ...p })),
  }));
  const { updated, removed } = applyNewSection(existing, polygon);
  for (const id of removed) delete draft.ceilings[id];
  for (const [id, parts] of updated) {
    draft.ceilings[id]!.polygon = parts[0]!;
    for (const extra of parts.slice(1)) {
      const nid = newId();
      draft.ceilings[nid] = {
        ...(JSON.parse(JSON.stringify(draft.ceilings[id])) as Draft<Project>['ceilings'][Id]),
        id: nid,
        polygon: extra,
      };
    }
  }
  const id = newId();
  draft.ceilings[id] = {
    id,
    levelId: levelIdOf(draft),
    polygon,
    shape: { kind: 'flat', height },
  };
}

const MIN_SECTION_MM = 100;

/**
 * Draws a rectangular ceiling section; it is cut out of every section it overlaps. While the ui
 * store has a `ceilingScope`, the rectangle is first clipped to that room's inner polygon: pieces
 * with a side under 100 mm are dropped, and a draw that leaves nothing is refused.
 */
export function addCeilingRect(a: Vec2, b: Vec2, height: number): boolean {
  const x0 = roundMm(Math.min(a.x, b.x));
  const x1 = roundMm(Math.max(a.x, b.x));
  const y0 = roundMm(Math.min(a.y, b.y));
  const y1 = roundMm(Math.max(a.y, b.y));
  if (x1 - x0 < MIN_SECTION_MM || y1 - y0 < MIN_SECTION_MM) return fail('Draw a larger section');
  const rect = [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
  let polygons: Vec2[][] = [rect];
  const scope = useUiStore.getState().ceilingScope;
  if (scope) {
    const inner = state().derived.rooms[scope]?.inner;
    if (!inner) return fail('That room no longer exists');
    polygons = orthoIntersectAll([rect], [inner]).filter((p) => {
      const xs = p.map((v) => v.x);
      const ys = p.map((v) => v.y);
      return (
        Math.max(...xs) - Math.min(...xs) >= MIN_SECTION_MM &&
        Math.max(...ys) - Math.min(...ys) >= MIN_SECTION_MM
      );
    });
    if (polygons.length === 0) return fail('Draw the section inside the selected room');
  }
  return state().commit(
    'Add ceiling section',
    (draft) => {
      for (const polygon of polygons) placeSection(draft, polygon, height);
    },
    { structural: true },
  );
}

/**
 * Sets a room's ceiling height: the base height (the flat height covering the largest area inside
 * the room) is changed to `height` for the parts of those sections that lie inside the room. Steps
 * of other heights, sloped sections and the parts of sections that extend into other rooms are
 * untouched. One structural commit.
 */
export function setRoomCeilingHeight(roomId: Id, height: number): boolean {
  const bad = ceilingHeightError(height);
  if (bad) return fail(bad);
  const s = state();
  const inner = s.derived.rooms[roomId]?.inner;
  if (!s.project.rooms[roomId] || !inner) return fail('That room no longer exists');
  const base = roomBaseHeight(s.project.ceilings, inner);
  if (base === height) return false;
  const targets = Object.values(s.project.ceilings)
    .filter((c) => c.shape.kind === 'flat' && c.shape.height === base)
    .map((c) => c.id);
  return state().commit(
    'Change room ceiling height',
    (draft) => {
      for (const id of targets) {
        const section = draft.ceilings[id];
        if (!section) continue;
        const pieces = orthoIntersectAll([current(section).polygon], [inner]);
        if (pieces.length === 0) continue;
        if (totalArea(pieces) === totalArea([current(section).polygon])) {
          section.shape = { kind: 'flat', height };
          continue;
        }
        for (const piece of pieces) placeSection(draft, piece, height);
      }
    },
    { structural: true },
  );
}

export function setCeilingHeight(id: Id, height: number): boolean {
  const bad = ceilingHeightError(height);
  if (bad) return fail(bad);
  return state().commit('Change ceiling height', (d) => {
    const c = d.ceilings[id];
    if (c) c.shape = { kind: 'flat', height };
  });
}

export function renameRoom(id: Id, name: string): boolean {
  const room = state().project.rooms[id];
  if (!room) return fail('That room no longer exists');
  const next = name.trim();
  if (!next) return fail('A room needs a name');
  if (next === room.name) return false;
  return state().commit('Rename room', (d) => void (d.rooms[id]!.name = next));
}
