import {
  AabbGridIndex,
  aabbToOBB,
  collisionFlags,
  doubleDoorLeaves,
  footprintOBB,
  obbBounds,
  snapPosition,
  swingZone,
  type Aabb,
  type HelperSettings,
  type OBB2,
  type PlacedItem,
  type SnapNeighbour,
  type WallFaceLine,
} from '@rp/geometry';
import { hasLeaves, hasSwing, openingSwing, type Id, type Project, type Vec3 } from '@rp/schema';
import { planClearance } from '../objects/clearance';
import { objectSize } from '../objects/partBox';
import { expandToLeaves } from '../objects/selection';
import { extentOf, isLeaning } from '../objects/transform';
import { placeObjects } from '../objects/actions';
import { useDragStore } from '../store/dragStore';
import type { Derived } from '../store/derived';
import { inActiveVariant } from '../store/variants';

interface Info {
  id: Id;
  start: Vec3;
  /** Plan box of the object including its lean. */
  w: number;
  d: number;
  /** Lowest and highest point above the origin (0 and the height when upright). */
  lo: number;
  hi: number;
  /** True when tilt or pivot is set, so the origin is not its lowest point. */
  leaning: boolean;
  yaw: number;
  clearance?: { front: number; back: number; left: number; right: number };
}

export const infoOf = (p: Project, id: Id): Info | null => {
  const o = p.objects[id];
  if (!o || o.childObjectIds) return null;
  const size = objectSize(
    o.partIds.map((pid) => p.parts[pid]).filter((x): x is NonNullable<typeof x> => !!x),
  );
  const ext = extentOf(size, o.rotation);
  return {
    id,
    start: o.position,
    w: ext.w,
    d: ext.d,
    lo: ext.lo,
    hi: ext.hi,
    leaning: isLeaning(o.rotation),
    yaw: o.rotation.y,
    ...(o.clearance ? { clearance: planClearance(o.clearance, o.mirrorX) } : {}),
  };
};

export const itemOf = (i: Info, pos: Vec3, withClearance: boolean): PlacedItem => ({
  id: i.id,
  obb: footprintOBB({ x: pos.x, z: pos.z }, { w: i.w, d: i.d }, i.yaw),
  y0: pos.y + i.lo,
  y1: pos.y + i.hi,
  ...(withClearance && i.clearance
    ? { clearance: footprintOBB({ x: pos.x, z: pos.z }, { w: i.w, d: i.d }, i.yaw, i.clearance) }
    : {}),
});

/** Inner faces of every room as lines, used for flush-to-wall snapping. */
export function wallFaceLines(derived: Derived): WallFaceLine[] {
  const lines: WallFaceLine[] = [];
  for (const r of Object.values(derived.rooms)) {
    for (const e of r.edges) {
      if (e.from.x === e.to.x)
        lines.push({
          axis: 'x',
          at: e.from.x,
          lo: Math.min(e.from.y, e.to.y),
          hi: Math.max(e.from.y, e.to.y),
        });
      else
        lines.push({
          axis: 'z',
          at: e.from.y,
          lo: Math.min(e.from.x, e.to.x),
          hi: Math.max(e.from.x, e.to.x),
        });
    }
  }
  return lines;
}

/**
 * Swing zones as plan rectangles: one per swing door and casement window, and one per leaf of a
 * double door, each as wide as its own leaf and on the jamb it is hinged on.
 */
export function swingZones(p: Project): OBB2[] {
  const zones: OBB2[] = [];
  for (const o of Object.values(p.openings)) {
    if (!hasSwing(o.kind)) continue;
    const w = p.walls[o.wallId];
    if (!w) continue;
    const a = p.nodes[w.startNodeId]!.pos;
    const b = p.nodes[w.endNodeId]!.pos;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const side = openingSwing(o) === 'in' ? -1 : 1;
    if (hasLeaves(o.kind)) {
      for (const leaf of doubleDoorLeaves(o))
        zones.push(
          swingZone(a, d, o.offset, o.width, side, {
            width: leaf.u1 - leaf.u0,
            hinge: leaf.hinge,
          }),
        );
    } else {
      zones.push(swingZone(a, d, o.offset, o.width, side));
    }
  }
  return zones;
}

const PAD = 100;
const inflate = (b: Aabb, by: number): Aabb => ({
  minX: b.minX - by,
  minY: b.minY - by,
  maxX: b.maxX + by,
  maxY: b.maxY + by,
});

export interface DragController {
  /**
   * Moves the dragged object to the plan point `mm` (the pointer, in mm). With `elevation`, the
   * dragged object's origin is raised to that height instead of being held at its start height,
   * and the other members of a multi-object drag rise or fall by the same amount.
   */
  move: (mm: { x: number; y: number }, alt: boolean, elevation?: number) => void;
  /** Commits the final positions as one history entry. Returns false if nothing moved. */
  end: () => boolean;
  cancel: () => void;
  moved: () => boolean;
}

/**
 * Drag session: indexes the other objects and the walls once, then each pointer move only
 * queries the grid around the dragged object, so cost does not grow with the object count.
 * The final position is committed once, on release.
 */
export function beginDrag(
  p: Project,
  derived: Derived,
  helpers: HelperSettings,
  selectedIds: readonly Id[],
  grabbedId: Id,
  startMm: { x: number; y: number },
): DragController | null {
  const leaves = expandToLeaves(p.objects, selectedIds).filter((id) => !p.objects[id]!.locked);
  if (!leaves.includes(grabbedId)) return null;
  const infos = new Map(leaves.map((id) => [id, infoOf(p, id)!]));
  const grabbed = infos.get(grabbedId)!;
  const moving = new Set(leaves);

  const index = new AabbGridIndex();
  const placed = new Map<Id, PlacedItem & { top: number }>();
  for (const o of Object.values(p.objects)) {
    // objects of a room's other designs are not drawn, so they are no snap or collision target
    if (o.childObjectIds || moving.has(o.id) || !inActiveVariant(p.rooms, o)) continue;
    const info = infoOf(p, o.id);
    if (!info) continue;
    const item = itemOf(info, o.position, true);
    placed.set(o.id, { ...item, top: o.position.y + info.hi, hidden: o.hidden });
    if (!o.hidden) index.set(o.id, obbBounds(item.obb));
  }
  const walls: OBB2[] = [];
  const wallIdx = new AabbGridIndex();
  Object.entries(derived.footprints).forEach(([id, poly]) => {
    const xs = poly.map((q) => q.x);
    const ys = poly.map((q) => q.y);
    const box = {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
    };
    wallIdx.set(id, box);
    walls.push(aabbToOBB(box));
  });
  const wallObbs = new Map(Object.keys(derived.footprints).map((id, i) => [id, walls[i]!]));
  const faces = wallFaceLines(derived);
  const swings = swingZones(p);

  const half = (i: Info) => {
    const t = (i.yaw * Math.PI) / 180;
    return {
      x: (Math.abs(Math.cos(t)) * i.w + Math.abs(Math.sin(t)) * i.d) / 2,
      z: (Math.abs(Math.sin(t)) * i.w + Math.abs(Math.cos(t)) * i.d) / 2,
    };
  };
  const h = half(grabbed);

  // an upright object cannot be lowered through the floor: the lowest of them limits the drop
  const minDy = -Math.min(
    Infinity,
    ...[...infos.values()].filter((i) => !i.leaning).map((i) => i.start.y),
  );

  let latest: Record<Id, Vec3> = {};
  let didMove = false;

  return {
    moved: () => didMove,
    move: (mm, alt, elevation) => {
      const dx = mm.x - startMm.x;
      const dz = mm.y - startMm.y;
      const lifting = elevation !== undefined;
      const want = {
        x: grabbed.start.x + dx,
        z: grabbed.start.z + dz,
        y: lifting
          ? grabbed.start.y + Math.max(elevation - grabbed.start.y, minDy)
          : grabbed.start.y,
      };
      const box: Aabb = {
        minX: want.x - h.x,
        maxX: want.x + h.x,
        minY: want.z - h.z,
        maxY: want.z + h.z,
      };
      const nearIds = index.query(inflate(box, PAD));
      const neighbours: SnapNeighbour[] = nearIds.map((id) => {
        const it = placed.get(id)!;
        return { box: obbBounds(it.obb), top: it.top };
      });
      const snapped = snapPosition(
        // the lowest point of the object is what rests on a floor or a neighbour
        { x: want.x, z: want.z, y: want.y + grabbed.lo, halfX: h.x, halfZ: h.z },
        helpers,
        neighbours,
        faces,
        alt,
      );
      const sx = snapped.position.x - grabbed.start.x;
      const sz = snapped.position.z - grabbed.start.z;
      const sy = lifting
        ? Math.max(snapped.position.y - grabbed.lo - grabbed.start.y, minDy)
        : snapped.position.y - grabbed.lo - grabbed.start.y;
      const positions: Record<Id, Vec3> = {};
      for (const [id, info] of infos) {
        positions[id] =
          id === grabbedId
            ? { x: snapped.position.x, y: grabbed.start.y + sy, z: snapped.position.z }
            : { x: info.start.x + sx, y: info.start.y + (lifting ? sy : 0), z: info.start.z + sz };
      }
      const flags: Record<Id, { collides: boolean; clearance: boolean }> = {};
      if (helpers.collision || helpers.clearance) {
        const nearWalls = wallIdx.query(inflate(box, PAD * 5)).map((id) => wallObbs.get(id)!);
        for (const [id, info] of infos) {
          const pos = positions[id]!;
          const item = itemOf(info, pos, helpers.clearance);
          const around = index
            .query(inflate(obbBounds(item.obb), PAD * 8))
            .map((n) => placed.get(n)!);
          const f = collisionFlags(
            item,
            around,
            helpers.collision ? nearWalls : [],
            helpers.collision ? swings : [],
          );
          flags[id] = {
            collides: helpers.collision && f.collides,
            clearance: helpers.clearance && f.clearanceOverlap,
          };
        }
      }
      latest = positions;
      didMove = sx !== 0 || sz !== 0 || sy !== 0;
      useDragStore
        .getState()
        .setObjects(positions, helpers.alignGuides ? snapped.guides : [], flags);
    },
    end: () => {
      useDragStore.getState().clear();
      if (!didMove) return false;
      return placeObjects(latest);
    },
    cancel: () => useDragStore.getState().clear(),
  };
}
