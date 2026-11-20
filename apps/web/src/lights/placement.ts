import {
  AabbGridIndex,
  DEFAULT_CEILING_MM,
  footprintOBB,
  obbBounds,
  planeHeightAt,
  type OBB2,
  type WallFaceLine,
} from '@rp/geometry';
import {
  isCeilingKind,
  type Id,
  type LightKind,
  type Project,
  type Vec2,
  type Vec3,
} from '@rp/schema';
import { roundMm } from '@rp/units';
import { roomAt } from '../objects/actions';
import { inActiveVariant } from '../store/variants';
import { infoOf, wallFaceLines } from '../plan2d/objectDrag';
import type { Derived } from '../store/derived';
import { roomBaseHeight } from '../store/roomCeilings';
import {
  CEILING_DROP,
  LIGHT_LIFT,
  SNAP_CEILING_DROP,
  WALL_LAMP_DEPTH,
  WALL_LAMP_HEIGHT,
  WALL_SNAP_MM,
} from './kinds';

/** Where a lamp ends up: the stored fields that depend on where it stands. */
export interface LightPose {
  position: { x: number; y: number; z: number };
  yaw?: number;
  roomId?: Id;
  variantId?: Id;
}

interface Section {
  poly: readonly Vec2[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  /** The height of a flat section; null for a sloped one. */
  height: number | null;
  /** The three points of a sloped section (x, height, plan y), null for a flat one. */
  plane: readonly [Vec3, Vec3, Vec3] | null;
}

interface Support {
  obb: OBB2;
  top: number;
}

/** Everything a placement looks up, built once per drag or per add so a move does no scans. */
export interface PlaceEnv {
  project: Project;
  derived: Derived;
  sections: Section[];
  supports: Map<Id, Support>;
  supportIndex: AabbGridIndex;
  faces: WallFaceLine[];
}

export function buildPlaceEnv(project: Project, derived: Derived): PlaceEnv {
  const sections: Section[] = [];
  for (const c of Object.values(project.ceilings)) {
    const xs = c.polygon.map((q) => q.x);
    const ys = c.polygon.map((q) => q.y);
    sections.push({
      poly: c.polygon,
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
      height: c.shape.kind === 'flat' ? c.shape.height : null,
      plane: c.shape.kind === 'plane' ? c.shape.points : null,
    });
  }
  const supports = new Map<Id, Support>();
  const supportIndex = new AabbGridIndex();
  for (const o of Object.values(project.objects)) {
    if (o.hidden || o.childObjectIds || !inActiveVariant(project.rooms, o)) continue;
    const info = infoOf(project, o.id);
    if (!info) continue;
    const obb = footprintOBB(
      { x: o.position.x, z: o.position.z },
      { w: info.w, d: info.d },
      info.yaw,
    );
    supports.set(o.id, { obb, top: o.position.y + info.hi });
    supportIndex.set(o.id, obbBounds(obb));
  }
  return { project, derived, sections, supports, supportIndex, faces: wallFaceLines(derived) };
}

function inPolygon(poly: readonly Vec2[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/**
 * The ceiling height over the point, or null when no section covers it. A flat section has its
 * height; a sloped one is evaluated on its plane at the point (a vertical plane has none and is
 * skipped). Where sections overlap the lowest one counts, because that is the surface a lamp
 * would meet first.
 */
export function ceilingHeightAt(env: PlaceEnv, x: number, z: number): number | null {
  let best: number | null = null;
  for (const s of env.sections) {
    if (x < s.minX || x > s.maxX || z < s.minY || z > s.maxY) continue;
    if (!inPolygon(s.poly, x, z)) continue;
    const h = s.plane ? planeHeightAt(s.plane, x, z) : s.height;
    if (h !== null && (best === null || h < best)) best = h;
  }
  return best;
}

/** The ceiling over the point: its section, else the room's base height, else the default. */
function ceilingOver(env: PlaceEnv, x: number, z: number): number {
  const hit = ceilingHeightAt(env, x, z);
  if (hit !== null) return hit;
  const room = roomAt(env.project, env.derived, x, z);
  const inner = room ? env.derived.rooms[room.roomId]?.inner : undefined;
  return inner ? roomBaseHeight(env.project.ceilings, inner) : DEFAULT_CEILING_MM;
}

/** The top of the highest object under the point, or 0 for the bare floor. */
export function supportHeightAt(env: PlaceEnv, x: number, z: number): number {
  let top = 0;
  for (const id of env.supportIndex.query({ minX: x, maxX: x, minY: z, maxY: z })) {
    const s = env.supports.get(id)!;
    const dx = x - s.obb.cx;
    const dz = z - s.obb.cy;
    const u = dx * s.obb.ux + dz * s.obb.uy;
    const v = dx * s.obb.vx + dz * s.obb.vy;
    if (Math.abs(u) <= s.obb.hx && Math.abs(v) <= s.obb.hy && s.top > top) top = s.top;
  }
  return top;
}

/** The yaw that makes a fixture's front (local +z) point along the plan direction (nx, nz). */
const yawFacing = (nx: number, nz: number): number =>
  Math.round((((Math.atan2(nx, nz) * 180) / Math.PI) % 360) + 360) % 360;

interface WallHit {
  x: number;
  z: number;
  yaw: number;
}

/** The nearest inner wall face within reach, with the lamp's spot flush against it. */
function wallHit(env: PlaceEnv, x: number, z: number): WallHit | null {
  let best: { d: number; hit: WallHit } | null = null;
  for (const f of env.faces) {
    const across = f.axis === 'x' ? x - f.at : z - f.at;
    const along = f.axis === 'x' ? z : x;
    const d = Math.abs(across);
    if (d > WALL_SNAP_MM || along < f.lo || along > f.hi) continue;
    if (best && d >= best.d) continue;
    // the pointer's side of the face is the room side
    const sign = across >= 0 ? 1 : -1;
    const out = f.at + sign * (WALL_LAMP_DEPTH / 2);
    best = {
      d,
      hit:
        f.axis === 'x'
          ? { x: out, z, yaw: yawFacing(sign, 0) }
          : { x, z: out, yaw: yawFacing(0, sign) },
    };
  }
  return best?.hit ?? null;
}

/**
 * Where a lamp of `kind` goes when the pointer is at (x, z). A ceiling kind hangs from the
 * ceiling section over the point (the room's base height when none covers it). A floor or table
 * lamp stands on the floor, or on top of the highest object under it. A wall lamp is pushed flush
 * against the nearest inner wall face within reach and faces into the room (unless `snapToWall`
 * is false). The room is the one
 * holding the point. `yaw` is kept for every kind unless a wall decides it. A `height` (mm) set
 * by the user replaces the height the kind would take.
 */
export function poseFor(
  env: PlaceEnv,
  kind: LightKind,
  x: number,
  z: number,
  yaw = 0,
  snapToWall = true,
  height?: number,
): LightPose {
  let px = roundMm(x);
  let pz = roundMm(z);
  let y: number;
  // wall lamps and strips always carry their yaw; the other kinds only when turned
  let outYaw: number | undefined =
    kind === 'wall' || kind === 'strip' || yaw !== 0 ? yaw : undefined;
  let room = roomAt(env.project, env.derived, px, pz);
  if (isCeilingKind(kind)) {
    y = ceilingOver(env, px, pz) - CEILING_DROP[kind as keyof typeof CEILING_DROP];
  } else if (kind === 'wall') {
    y = WALL_LAMP_HEIGHT;
    const hit = snapToWall ? wallHit(env, px, pz) : null;
    if (hit) {
      px = roundMm(hit.x);
      pz = roundMm(hit.z);
      outYaw = hit.yaw;
      room = roomAt(env.project, env.derived, px, pz);
    }
  } else {
    y = supportHeightAt(env, px, pz);
  }
  // a height set by hand stays between the floor and the ceiling over the lamp
  if (height !== undefined) {
    y = Math.max(0, Math.min(height, ceilingOver(env, px, pz) - LIGHT_LIFT[kind]));
  }
  return {
    position: { x: px, y: roundMm(y), z: pz },
    ...(outYaw !== undefined ? { yaw: outYaw } : {}),
    ...(room ? { roomId: room.roomId, variantId: room.variantId } : {}),
  };
}

/**
 * The anchor height that puts a lamp of `kind` against the ceiling over (x, z): the ceiling
 * height there minus `SNAP_CEILING_DROP` (the room's base height when no section covers the
 * point). Null for a wall lamp, which has no ceiling to go to.
 */
export function ceilingSnapHeight(
  env: PlaceEnv,
  kind: LightKind,
  x: number,
  z: number,
): number | null {
  if (kind === 'wall') return null;
  return roundMm(Math.max(0, ceilingOver(env, x, z) - SNAP_CEILING_DROP[kind]));
}
