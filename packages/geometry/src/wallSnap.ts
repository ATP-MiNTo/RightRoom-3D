import type { Id, Vec2 } from '@rp/schema';
import { roundMm } from '@rp/units';
import { AabbGridIndex, type Aabb } from './aabbIndex';
import { MIN_WALL_LENGTH } from './constants';
import { incidentWalls } from './graph';
import type { Guide } from './snap';
import type { GraphIn, GraphWall } from './types';

export type WallSnapKind =
  'node' | 'midpoint' | 'guideIntersection' | 'guide' | 'wall' | 'grid' | 'none';

export interface WallSnapResult {
  point: Vec2;
  kind: WallSnapKind;
  /** Node id for `node`, wall id for `midpoint` and `wall`. */
  targetId?: Id;
  /** `wall` only: the wall end the distance is measured from. */
  referenceNodeId?: Id;
  /** `wall` only: tape-measure distance from the reference corner's inner face. */
  distanceMm?: number;
  /** `wall` only: whether the position along the wall is free (a typed distance can place it). */
  alongWall?: boolean;
  guides: Guide[];
}

export interface WallSnapOptions {
  /** Capture radii in mm; callers derive them from pixels and the current zoom. */
  radiusMm: { node: number; mid: number; intersection: number; guide: number; wall: number };
  /** Grid step in mm, 0 for whole millimetres. */
  gridStep: number;
  /** Chain start: when set the result stays on the horizontal or vertical line through it. */
  start: Vec2 | null;
  /** Holding Alt: grid rounding only. */
  alt: boolean;
  guidesOn: boolean;
}

interface Span {
  lo: number;
  hi: number;
}

export interface WallSnapIndex {
  graph: GraphIn;
  nodes: AabbGridIndex;
  midpoints: AabbGridIndex;
  walls: AabbGridIndex;
  incident: Map<Id, Id[]>;
  /** Sorted unique node coordinates. */
  xs: number[];
  ys: number[];
  /** For each node x, the range of node y values on it (and the other way round). */
  xSpan: Map<number, Span>;
  ySpan: Map<number, Span>;
  /** Nodes on each x (and each y); spans are recomputed from these when a node moves. */
  xNodes: Map<number, Set<Id>>;
  yNodes: Map<number, Set<Id>>;
}

const pointBox = (p: Vec2): Aabb => ({ minX: p.x, minY: p.y, maxX: p.x, maxY: p.y });
const around = (p: Vec2, r: number): Aabb => ({
  minX: p.x - r,
  minY: p.y - r,
  maxX: p.x + r,
  maxY: p.y + r,
});

const midpointOf = (g: GraphIn, w: GraphWall): Vec2 => {
  const a = g.nodes[w.a]!;
  const b = g.nodes[w.b]!;
  return { x: roundMm((a.x + b.x) / 2), y: roundMm((a.y + b.y) / 2) };
};

function addTo(map: Map<number, Set<Id>>, key: number, id: Id): void {
  const set = map.get(key);
  if (set) set.add(id);
  else map.set(key, new Set([id]));
}

const segmentBox = (g: GraphIn, w: GraphWall): Aabb => {
  const a = g.nodes[w.a]!;
  const b = g.nodes[w.b]!;
  return {
    minX: Math.min(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxX: Math.max(a.x, b.x),
    maxY: Math.max(a.y, b.y),
  };
};

/** Range of `other` over the nodes in a bucket, or null for an empty bucket. */
function spanOf(ids: Set<Id>, g: GraphIn, other: 'x' | 'y'): Span | null {
  let span: Span | null = null;
  for (const id of ids) {
    const v = g.nodes[id]![other];
    if (!span) span = { lo: v, hi: v };
    else {
      span.lo = Math.min(span.lo, v);
      span.hi = Math.max(span.hi, v);
    }
  }
  return span;
}

/** Spatial index over nodes, wall midpoints and wall segments plus the sorted node coordinates. */
export function buildWallSnapIndex(graph: GraphIn): WallSnapIndex {
  const nodes = new AabbGridIndex();
  const midpoints = new AabbGridIndex();
  const walls = new AabbGridIndex();
  const xNodes = new Map<number, Set<Id>>();
  const yNodes = new Map<number, Set<Id>>();
  for (const [id, p] of Object.entries(graph.nodes)) {
    nodes.set(id, pointBox(p));
    addTo(xNodes, p.x, id);
    addTo(yNodes, p.y, id);
  }
  for (const w of Object.values(graph.walls)) {
    midpoints.set(w.id, pointBox(midpointOf(graph, w)));
    walls.set(w.id, segmentBox(graph, w));
  }
  const spans = (buckets: Map<number, Set<Id>>, other: 'x' | 'y') => {
    const m = new Map<number, Span>();
    for (const [k, ids] of buckets) m.set(k, spanOf(ids, graph, other)!);
    return m;
  };
  const sorted = (m: Map<number, unknown>) => [...m.keys()].sort((p, q) => p - q);
  return {
    graph,
    nodes,
    midpoints,
    walls,
    incident: incidentWalls(graph),
    xs: sorted(xNodes),
    ys: sorted(yNodes),
    xSpan: spans(xNodes, 'y'),
    ySpan: spans(yNodes, 'x'),
    xNodes,
    yNodes,
  };
}

/** What changed between two graphs: node ids and wall ids (including removed ones). */
export interface WallSnapChange {
  nodes: Iterable<Id>;
  walls: Iterable<Id>;
}

function insertSorted(values: number[], v: number): void {
  const i = lowerBound(values, v);
  if (values[i] !== v) values.splice(i, 0, v);
}

function removeSorted(values: number[], v: number): void {
  const i = lowerBound(values, v);
  if (values[i] === v) values.splice(i, 1);
}

/**
 * Brings `prev` up to date with `next` by touching only the changed nodes and walls (and the
 * walls meeting changed nodes). Sorted coordinates are kept with binary search and the span of a
 * coordinate is recomputed from its own bucket. `prev` is updated in place and returned: the
 * caller must not keep reading the old graph through it. The result matches
 * `buildWallSnapIndex(next)`.
 */
export function updateWallSnapIndex(
  prev: WallSnapIndex,
  next: GraphIn,
  changed: WallSnapChange,
): WallSnapIndex {
  const old = prev.graph;
  const nodeIds = new Set(changed.nodes);
  const wallIds = new Set(changed.walls);
  // Walls meeting a moved node change shape even if the caller did not list them.
  for (const n of nodeIds) for (const w of prev.incident.get(n) ?? []) wallIds.add(w);

  // Incident lists: drop the old entries of every changed wall, then add the new ones.
  for (const id of wallIds) {
    const w = old.walls[id];
    if (!w) continue;
    for (const n of [w.a, w.b]) {
      const list = prev.incident.get(n);
      if (!list) continue;
      const rest = list.filter((x) => x !== id);
      if (rest.length) prev.incident.set(n, rest);
      else prev.incident.delete(n);
    }
  }
  for (const id of wallIds) {
    const w = next.walls[id];
    if (!w) continue;
    for (const n of [w.a, w.b]) {
      const list = prev.incident.get(n);
      if (list) list.push(id);
      else prev.incident.set(n, [id]);
    }
  }
  // Walls meeting a changed node under the new graph (a wall can be new there).
  for (const n of nodeIds) for (const w of prev.incident.get(n) ?? []) wallIds.add(w);

  // Nodes: move between coordinate buckets and refresh the spans of the buckets involved.
  const dirtyX = new Set<number>();
  const dirtyY = new Set<number>();
  for (const id of nodeIds) {
    const was = prev.nodes.get(id);
    const now = next.nodes[id];
    if (was && now && was.minX === now.x && was.minY === now.y) continue;
    if (was) {
      for (const [buckets, key, dirty] of [
        [prev.xNodes, was.minX, dirtyX],
        [prev.yNodes, was.minY, dirtyY],
      ] as const) {
        const set = buckets.get(key);
        set?.delete(id);
        if (set && set.size === 0) buckets.delete(key);
        dirty.add(key);
      }
      prev.nodes.remove(id);
    }
    if (now) {
      prev.nodes.set(id, pointBox(now));
      addTo(prev.xNodes, now.x, id);
      addTo(prev.yNodes, now.y, id);
      dirtyX.add(now.x);
      dirtyY.add(now.y);
    }
  }
  const refresh = (
    buckets: Map<number, Set<Id>>,
    spans: Map<number, Span>,
    sortedKeys: number[],
    keys: Set<number>,
    other: 'x' | 'y',
  ) => {
    for (const k of keys) {
      const span = buckets.has(k) ? spanOf(buckets.get(k)!, next, other) : null;
      if (span) {
        spans.set(k, span);
        insertSorted(sortedKeys, k);
      } else {
        spans.delete(k);
        removeSorted(sortedKeys, k);
      }
    }
  };
  refresh(prev.xNodes, prev.xSpan, prev.xs, dirtyX, 'y');
  refresh(prev.yNodes, prev.ySpan, prev.ys, dirtyY, 'x');

  for (const id of wallIds) {
    const w = next.walls[id];
    if (w && next.nodes[w.a] && next.nodes[w.b]) {
      prev.midpoints.set(id, pointBox(midpointOf(next, w)));
      prev.walls.set(id, segmentBox(next, w));
    } else {
      prev.midpoints.remove(id);
      prev.walls.remove(id);
    }
  }
  prev.graph = next;
  return prev;
}

function lowerBound(values: readonly number[], target: number): number {
  let lo = 0;
  let hi = values.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (values[mid]! < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function nearestValue(
  values: readonly number[],
  target: number,
  radius: number,
  skip: readonly number[] = [],
): { value: number; d: number } | null {
  let best: { value: number; d: number } | null = null;
  for (let i = lowerBound(values, target - radius); i < values.length; i++) {
    const v = values[i]!;
    if (v > target + radius) break;
    if (skip.includes(v)) continue;
    const d = Math.abs(v - target);
    if (!best || d < best.d) best = { value: v, d };
  }
  return best;
}

const isHorizontal = (g: GraphIn, w: GraphWall): boolean => g.nodes[w.a]!.y === g.nodes[w.b]!.y;

/** Half the thickness of the thickest wall meeting `nodeId` across `wall`; 0 when none does. */
function perpendicularHalf(index: WallSnapIndex, nodeId: Id, wall: GraphWall): number {
  const g = index.graph;
  const horizontal = isHorizontal(g, wall);
  let half = 0;
  for (const id of index.incident.get(nodeId) ?? []) {
    const other = g.walls[id]!;
    if (id !== wall.id && isHorizontal(g, other) !== horizontal)
      half = Math.max(half, other.thickness / 2);
  }
  return half;
}

interface WallHit {
  point: Vec2;
  wall: GraphWall;
  d: number;
  free: boolean;
  /** Extent of the wall along its own axis. */
  lo: number;
  hi: number;
}

function nearestWallHit(
  index: WallSnapIndex,
  at: Vec2,
  radius: number,
  start: Vec2 | null,
  fixed: 'x' | 'y' | null,
): WallHit | null {
  const g = index.graph;
  let best: WallHit | null = null;
  for (const id of index.walls.query(around(at, radius))) {
    const w = g.walls[id]!;
    const a = g.nodes[w.a]!;
    const b = g.nodes[w.b]!;
    const horizontal = a.y === b.y;
    const lo = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
    const hi = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
    let along: number;
    let d: number;
    let free = true;
    if (fixed === null) {
      along = horizontal ? at.x : at.y;
      d = Math.abs(horizontal ? at.y - a.y : at.x - a.x);
    } else if (horizontal === (fixed === 'y')) {
      // Parallel to the drawing line: only a wall on that very line can be reached.
      if ((horizontal ? a.y : a.x) !== (fixed === 'y' ? start!.y : start!.x)) continue;
      along = horizontal ? at.x : at.y;
      d = 0;
    } else {
      // Crossing the drawing line at a fixed spot.
      along = fixed === 'y' ? start!.y : start!.x;
      d = Math.abs(horizontal ? at.y - a.y : at.x - a.x);
      free = false;
    }
    if (along < lo || along > hi || d > radius) continue;
    const point = horizontal ? { x: along, y: a.y } : { x: a.x, y: along };
    if (!best || d < best.d || (d === best.d && w.id < best.wall.id)) {
      best = { point, wall: w, d, free, lo, hi };
    }
  }
  return best;
}

function nearestAmong(
  ids: Id[],
  at: Vec2,
  radius: number,
  positionOf: (id: Id) => Vec2,
  accept: (p: Vec2) => boolean,
): { id: Id; point: Vec2 } | null {
  let best: { id: Id; point: Vec2; d: number } | null = null;
  for (const id of ids) {
    const point = positionOf(id);
    const d = Math.hypot(point.x - at.x, point.y - at.y);
    if (d > radius || !accept(point)) continue;
    if (!best || d < best.d || (d === best.d && id < best.id)) best = { id, point, d };
  }
  return best && { id: best.id, point: { ...best.point } };
}

/**
 * Snaps a point while drawing walls. Priority: node, wall midpoint, guide intersection, single
 * guide, point on a wall, grid. With a chain `start` the result always lies on the horizontal or
 * vertical line through it. Every lookup goes through the index, so cost does not grow with the
 * number of walls.
 */
export function snapWallPoint(
  cursor: Vec2,
  index: WallSnapIndex,
  o: WallSnapOptions,
): WallSnapResult {
  const { start, radiusMm: r } = o;
  const g = index.graph;
  const fixed: 'x' | 'y' | null = start
    ? Math.abs(cursor.x - start.x) >= Math.abs(cursor.y - start.y)
      ? 'y'
      : 'x'
    : null;
  const at: Vec2 =
    fixed === 'y'
      ? { x: cursor.x, y: start!.y }
      : fixed === 'x'
        ? { x: start!.x, y: cursor.y }
        : cursor;
  const round = (v: number) =>
    o.gridStep > 0 ? Math.round(v / o.gridStep) * o.gridStep : roundMm(v);
  const onGrid = (p: Vec2): Vec2 => ({
    x: fixed === 'x' ? start!.x : round(p.x),
    y: fixed === 'y' ? start!.y : round(p.y),
  });
  const gridKind: WallSnapKind = o.gridStep > 0 ? 'grid' : 'none';

  if (o.alt) return { point: onGrid(at), kind: gridKind, guides: [] };

  const usable = (p: Vec2): boolean =>
    (fixed === null || (fixed === 'y' ? p.y === start!.y : p.x === start!.x)) &&
    (!start || Math.hypot(p.x - start.x, p.y - start.y) >= MIN_WALL_LENGTH);

  const node = nearestAmong(
    index.nodes.query(around(at, r.node)),
    at,
    r.node,
    (id) => g.nodes[id]!,
    usable,
  );
  if (node) return { point: node.point, kind: 'node', targetId: node.id, guides: [] };

  const mid = nearestAmong(
    index.midpoints.query(around(at, r.mid)),
    at,
    r.mid,
    (id) => midpointOf(g, g.walls[id]!),
    usable,
  );
  if (mid) return { point: mid.point, kind: 'midpoint', targetId: mid.id, guides: [] };

  const hit = nearestWallHit(index, at, r.wall, start, fixed);

  const wallResult = (h: WallHit): WallSnapResult | null => {
    const w = h.wall;
    const horizontal = isHorizontal(g, w);
    const coord = (p: Vec2) => (horizontal ? p.x : p.y);
    // A rounded position never leaves the wall; past the end it becomes the end node.
    const along = h.free ? Math.min(h.hi, Math.max(h.lo, round(coord(h.point)))) : coord(h.point);
    const point = horizontal ? { x: along, y: h.point.y } : { x: h.point.x, y: along };
    const ends = [w.a, w.b].map((id) => ({ id, d: Math.abs(coord(g.nodes[id]!) - along) }));
    const [near, far] = ends[0]!.d <= ends[1]!.d ? [ends[0]!, ends[1]!] : [ends[1]!, ends[0]!];
    if (near.d < MIN_WALL_LENGTH || far.d < MIN_WALL_LENGTH) {
      const endNode = near.d < MIN_WALL_LENGTH ? near : far;
      const p = g.nodes[endNode.id]!;
      return usable(p) ? { point: { ...p }, kind: 'node', targetId: endNode.id, guides: [] } : null;
    }
    if (!usable(point)) return null;
    return {
      point,
      kind: 'wall',
      targetId: w.id,
      referenceNodeId: near.id,
      distanceMm: Math.max(0, near.d - perpendicularHalf(index, near.id, w)),
      alongWall: h.free,
      guides: [],
    };
  };

  if (o.guidesOn) {
    const wallLine = hit
      ? {
          horizontal: isHorizontal(g, hit.wall),
          value: g.nodes[hit.wall.a]![isHorizontal(g, hit.wall) ? 'y' : 'x'],
        }
      : null;
    const guide = snapGuides(index, at, r, start, fixed, wallLine, round);
    if (guide && usable(guide.result.point)) {
      // A wall the drawing line crosses wins when it is at least as near as the guide.
      if (hit && !hit.free && hit.d <= guide.d) {
        const crossed = wallResult(hit);
        if (crossed) return crossed;
      }
      return guide.result;
    }
  }

  const onWall = hit && wallResult(hit);
  if (onWall) return onWall;

  return { point: onGrid(at), kind: gridKind, guides: [] };
}

function snapGuides(
  index: WallSnapIndex,
  at: Vec2,
  r: WallSnapOptions['radiusMm'],
  start: Vec2 | null,
  fixed: 'x' | 'y' | null,
  wallLine: { horizontal: boolean; value: number } | null,
  round: (v: number) => number,
): { result: WallSnapResult; d: number } | null {
  // A wall's own line is no alignment hint while the cursor is on that wall.
  const skipX = wallLine && !wallLine.horizontal ? [wallLine.value] : [];
  const skipY = wallLine?.horizontal ? [wallLine.value] : [];
  const reach = Math.max(r.intersection, r.guide);
  const xGuide = (x: number, y: number): Guide => {
    const s = index.xSpan.get(x)!;
    return { axis: 'x', value: x, from: Math.min(s.lo, y), to: Math.max(s.hi, y) };
  };
  const yGuide = (y: number, x: number): Guide => {
    const s = index.ySpan.get(y)!;
    return { axis: 'z', value: y, from: Math.min(s.lo, x), to: Math.max(s.hi, x) };
  };

  if (fixed === 'y' || fixed === 'x') {
    // Only the coordinate along the drawing line can snap; the other is the line itself.
    const free = fixed === 'y' ? 'x' : 'y';
    const values = free === 'x' ? index.xs : index.ys;
    const skip = [...(free === 'x' ? skipX : skipY), start![free]];
    const hit = nearestValue(values, at[free], r.guide, skip);
    if (!hit) return null;
    const point = fixed === 'y' ? { x: hit.value, y: start!.y } : { x: start!.x, y: hit.value };
    return {
      d: hit.d,
      result: {
        point,
        kind: 'guide',
        guides: [free === 'x' ? xGuide(point.x, point.y) : yGuide(point.y, point.x)],
      },
    };
  }

  const gx = nearestValue(index.xs, at.x, reach, skipX);
  const gy = nearestValue(index.ys, at.y, reach, skipY);
  if (gx && gy && gx.d <= r.intersection && gy.d <= r.intersection) {
    const point = { x: gx.value, y: gy.value };
    return {
      d: Math.max(gx.d, gy.d),
      result: {
        point,
        kind: 'guideIntersection',
        guides: [xGuide(point.x, point.y), yGuide(point.y, point.x)],
      },
    };
  }
  const single = [gx, gy]
    .map((h, i) => ({ h, axis: i === 0 ? 'x' : 'y' }))
    .filter((c) => c.h && c.h.d <= r.guide)
    .sort((p, q) => p.h!.d - q.h!.d)[0];
  if (!single) return null;
  const point =
    single.axis === 'x'
      ? { x: single.h!.value, y: wallLine?.horizontal ? wallLine.value : round(at.y) }
      : { x: wallLine && !wallLine.horizontal ? wallLine.value : round(at.x), y: single.h!.value };
  return {
    d: single.h!.d,
    result: {
      point,
      kind: 'guide',
      guides: [single.axis === 'x' ? xGuide(point.x, point.y) : yGuide(point.y, point.x)],
    },
  };
}

/**
 * The point on a wall's centre line at a tape-measure distance from the inner face of the
 * reference corner; null when it falls within the wall's end zones.
 */
export function pointAtWallDistance(
  index: WallSnapIndex,
  wallId: Id,
  referenceNodeId: Id,
  distanceMm: number,
): Vec2 | null {
  const g = index.graph;
  const w = g.walls[wallId];
  const from = g.nodes[referenceNodeId];
  if (distanceMm <= 0 || !w || !from || (w.a !== referenceNodeId && w.b !== referenceNodeId))
    return null;
  const to = g.nodes[w.a === referenceNodeId ? w.b : w.a]!;
  const length = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
  const centre = distanceMm + perpendicularHalf(index, referenceNodeId, w);
  if (centre < MIN_WALL_LENGTH || centre > length - MIN_WALL_LENGTH) return null;
  return {
    x: from.x + Math.sign(to.x - from.x) * centre,
    y: from.y + Math.sign(to.y - from.y) * centre,
  };
}

/** Whether `p` is exactly on a node or on a wall's centre line (ends included). */
export function touchesWalls(index: WallSnapIndex, p: Vec2): boolean {
  const g = index.graph;
  if (index.nodes.query(pointBox(p)).some((id) => g.nodes[id]!.x === p.x && g.nodes[id]!.y === p.y))
    return true;
  return index.walls.query(pointBox(p)).length > 0;
}
