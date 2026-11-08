import type { GrowSide, Id, Vec2 } from '@rp/schema';
import { MIN_WALL_LENGTH } from './constants';
import { wallAxis } from './graph';
import { innerLength } from './measure';
import type { DetectedRoom, RoomSides } from './rooms';
import type { GraphIn } from './types';

export type MoveResult = { moved: Record<Id, Vec2> } | { error: string };

class UnionFind {
  private parent = new Map<Id, Id>();
  find(x: Id): Id {
    let r = x;
    while (this.parent.has(r)) r = this.parent.get(r)!;
    let c = x;
    while (c !== r) {
      const n = this.parent.get(c)!;
      this.parent.set(c, r);
      c = n;
    }
    return r;
  }
  union(a: Id, b: Id): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

/**
 * Nodes joined by vertical walls share x; nodes joined by horizontal walls share y. Moving a
 * node along an axis shifts its whole class, so every wall keeps its direction.
 */
function classes(g: GraphIn): { x: UnionFind; y: UnionFind } {
  const x = new UnionFind();
  const y = new UnionFind();
  for (const w of Object.values(g.walls)) {
    if (wallAxis(g, w).horizontal) y.union(w.a, w.b);
    else x.union(w.a, w.b);
  }
  return { x, y };
}

function segmentsTouch(p1: Vec2, p2: Vec2, p3: Vec2, p4: Vec2): boolean {
  const cross = (a: Vec2, b: Vec2, c: Vec2) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const onSeg = (a: Vec2, b: Vec2, c: Vec2) =>
    Math.min(a.x, b.x) <= c.x &&
    c.x <= Math.max(a.x, b.x) &&
    Math.min(a.y, b.y) <= c.y &&
    c.y <= Math.max(a.y, b.y);
  const d1 = cross(p3, p4, p1);
  const d2 = cross(p3, p4, p2);
  const d3 = cross(p1, p2, p3);
  const d4 = cross(p1, p2, p4);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0)))
    return true;
  return (
    (d1 === 0 && onSeg(p3, p4, p1)) ||
    (d2 === 0 && onSeg(p3, p4, p2)) ||
    (d3 === 0 && onSeg(p1, p2, p3)) ||
    (d4 === 0 && onSeg(p1, p2, p4))
  );
}

/** Applies `delta` to the node's x- and y-class and validates the resulting graph. */
export function moveNodeOrtho(g: GraphIn, nodeId: Id, delta: Vec2): MoveResult {
  if (!g.nodes[nodeId]) return { error: `unknown node ${nodeId}` };
  const { x, y } = classes(g);
  const rx = x.find(nodeId);
  const ry = y.find(nodeId);
  const moved: Record<Id, Vec2> = {};
  for (const [id, p] of Object.entries(g.nodes)) {
    const dx = delta.x !== 0 && x.find(id) === rx ? delta.x : 0;
    const dy = delta.y !== 0 && y.find(id) === ry ? delta.y : 0;
    if (dx !== 0 || dy !== 0) moved[id] = { x: p.x + dx, y: p.y + dy };
  }
  return checkMove(g, moved);
}

/**
 * Validates moving the given nodes to new positions: no wall touching a moved node may become
 * shorter than the minimum, flip direction, stop being axis-aligned (if it was) or cross another
 * wall. Returns the moves unchanged when they are fine.
 */
export function checkMove(g: GraphIn, moved: Record<Id, Vec2>): MoveResult {
  const pos = (id: Id): Vec2 => moved[id] ?? g.nodes[id]!;

  const touched = Object.values(g.walls).filter((w) => w.a in moved || w.b in moved);
  for (const w of touched) {
    const a = pos(w.a);
    const b = pos(w.b);
    const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    const flipped =
      Math.sign(b.x - a.x) !== Math.sign(g.nodes[w.b]!.x - g.nodes[w.a]!.x) ||
      Math.sign(b.y - a.y) !== Math.sign(g.nodes[w.b]!.y - g.nodes[w.a]!.y);
    const was = g.nodes[w.a]!;
    const wasEnd = g.nodes[w.b]!;
    const axisAligned = (p: Vec2, q: Vec2) => p.x === q.x || p.y === q.y;
    if (axisAligned(was, wasEnd) && !axisAligned(a, b)) {
      return { error: `wall ${w.id} would stop being straight` };
    }
    if (len < MIN_WALL_LENGTH || flipped) {
      return { error: `wall ${w.id} would be shorter than ${MIN_WALL_LENGTH} mm` };
    }
  }
  const all = Object.values(g.walls);
  for (const w of touched) {
    for (const o of all) {
      if (o.id === w.id || o.a === w.a || o.a === w.b || o.b === w.a || o.b === w.b) continue;
      if (segmentsTouch(pos(w.a), pos(w.b), pos(o.a), pos(o.b))) {
        return { error: `wall ${w.id} would cross wall ${o.id}` };
      }
    }
  }
  return { moved };
}

/** Moves a wall sideways. Both end nodes share a class, so one call shifts the whole wall. */
export function moveWallPerpendicular(g: GraphIn, wallId: Id, offset: number): MoveResult {
  const w = g.walls[wallId];
  if (!w) return { error: `unknown wall ${wallId}` };
  const { horizontal } = wallAxis(g, w);
  return moveNodeOrtho(g, w.a, horizontal ? { x: 0, y: offset } : { x: offset, y: 0 });
}

/**
 * The straight line a wall belongs to: the wall plus every wall connected to it through
 * collinear walls. These are exactly the walls that `moveWallPerpendicular` carries sideways.
 */
export function collinearWallIds(g: GraphIn, wallId: Id): Id[] {
  const w = g.walls[wallId];
  if (!w) return [];
  const { horizontal } = wallAxis(g, w);
  const { x, y } = classes(g);
  const cls = horizontal ? y : x;
  const root = cls.find(w.a);
  return Object.values(g.walls)
    .filter((o) => wallAxis(g, o).horizontal === horizontal && cls.find(o.a) === root)
    .map((o) => o.id);
}

const normalOf = (d: Vec2, face: 'left' | 'right'): Vec2 =>
  face === 'left' ? { x: d.y, y: -d.x } : { x: -d.y, y: d.x };

export interface OneSidedInput {
  wallId: Id;
  /** The face of `wallId` that moves outward; the opposite face stays put. */
  growing: 'left' | 'right';
  /** New thickness minus old thickness (an even integer). */
  delta: number;
  roomSides: (wallId: Id) => RoomSides | undefined;
  storedGrow: (wallId: Id) => GrowSide | undefined;
}

export type OneSidedResult =
  | { moved: Record<Id, Vec2>; line: Id[] }
  | { error: 'room'; wallId: Id; face: 'left' | 'right' }
  | { error: 'too-thin'; wallId: Id }
  | { error: 'move'; message: string };

/**
 * The first other wall on the line whose face on the growing world side has a room, unless that
 * wall's own stored grow already points to the same world side. The selected wall itself never
 * blocks. Returns the wall and which of its own faces it is.
 */
export function lineBlocker(
  g: GraphIn,
  input: Pick<OneSidedInput, 'wallId' | 'growing' | 'roomSides' | 'storedGrow'>,
): { wallId: Id; face: 'left' | 'right' } | null {
  const w = g.walls[input.wallId];
  if (!w) return null;
  const n = normalOf(wallAxis(g, w).d, input.growing);
  for (const id of collinearWallIds(g, input.wallId)) {
    if (id === input.wallId) continue;
    const ln = normalOf(wallAxis(g, g.walls[id]!).d, 'left');
    const face = ln.x === n.x && ln.y === n.y ? 'left' : 'right';
    if (!input.roomSides(id)?.[face]) continue;
    if (input.storedGrow(id) === face) continue;
    return { wallId: id, face };
  }
  return null;
}

/**
 * Thickens (or thins) a whole straight line on one side: every wall of the line changes by
 * `delta` and the line shifts delta / 2 towards the growing face, so the opposite face stays
 * put. Checks, in order: a room on another wall's growing face, the 20 mm floor on every wall of
 * the line, then the validity of the sideways move.
 */
export function oneSidedThickness(g: GraphIn, input: OneSidedInput): OneSidedResult {
  const w = g.walls[input.wallId];
  if (!w) return { error: 'move', message: `unknown wall ${input.wallId}` };
  const blocker = lineBlocker(g, input);
  if (blocker) return { error: 'room', ...blocker };
  const line = collinearWallIds(g, input.wallId);
  const tooThin = line.find((id) => g.walls[id]!.thickness + input.delta < 20);
  if (tooThin) return { error: 'too-thin', wallId: tooThin };
  const n = normalOf(wallAxis(g, w).d, input.growing);
  const result = moveWallPerpendicular(g, input.wallId, ((n.x + n.y) * input.delta) / 2);
  if ('error' in result) return { error: 'move', message: result.error };
  return { moved: result.moved, line };
}

/**
 * Makes the room-side face of `wallId` exactly `innerLen` long by sliding the far end node
 * along the wall. Errors out if a joint prevents the exact length.
 */
export function setInnerLength(
  g: GraphIn,
  room: Pick<DetectedRoom, 'edges'>,
  wallId: Id,
  innerLen: number,
): MoveResult {
  const w = g.walls[wallId];
  if (!w) return { error: `unknown wall ${wallId}` };
  const current = innerLength(g, room, wallId);
  if (current === null) return { error: `wall ${wallId} is not part of this room` };
  const { d } = wallAxis(g, w);
  const grow = innerLen - current;
  if (grow === 0) return { moved: {} };
  const result = moveNodeOrtho(g, w.b, { x: d.x * grow, y: d.y * grow });
  if ('error' in result) return result;
  const after: GraphIn = {
    nodes: { ...g.nodes, ...result.moved },
    walls: g.walls,
  };
  const measured = innerLength(after, room, wallId);
  if (measured !== innerLen) {
    return { error: 'a joint along this wall changed, so the exact length cannot be reached' };
  }
  return result;
}

/**
 * Makes the centre line of `wallId` exactly `centreLen` long by sliding the far end node along
 * the wall. Like `setInnerLength`, the nodes joined to that node by perpendicular walls move with
 * it, so every wall keeps its direction.
 */
export function setCentreLength(g: GraphIn, wallId: Id, centreLen: number): MoveResult {
  const w = g.walls[wallId];
  if (!w) return { error: `unknown wall ${wallId}` };
  const a = g.nodes[w.a]!;
  const b = g.nodes[w.b]!;
  const grow = centreLen - (Math.abs(b.x - a.x) + Math.abs(b.y - a.y));
  if (grow === 0) return { moved: {} };
  const { d } = wallAxis(g, w);
  const result = moveNodeOrtho(g, w.b, { x: d.x * grow, y: d.y * grow });
  if ('error' in result) return result;
  const after = { ...g.nodes, ...result.moved };
  const p = after[w.a]!;
  const q = after[w.b]!;
  if (Math.abs(q.x - p.x) + Math.abs(q.y - p.y) !== centreLen) {
    return { error: 'a joint along this wall changed, so the exact length cannot be reached' };
  }
  return result;
}
