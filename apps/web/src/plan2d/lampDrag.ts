import {
  obbBounds,
  snapPosition,
  type Aabb,
  type Guide,
  type HelperSettings,
  type SnapNeighbour,
} from '@rp/geometry';
import { MAX_STRIP_LENGTH, MIN_STRIP_LENGTH, lightLength, type Id, type Project } from '@rp/schema';
import { lightHalf } from '../lights/kinds';
import { clampLumens, placeLights } from '../lights/actions';
import { buildPlaceEnv, poseFor, type LightPose } from '../lights/placement';
import { useDragStore } from '../store/dragStore';
import type { Derived } from '../store/derived';

export interface LampDrag {
  /**
   * Moves the grabbed lamp towards the plan point `mm` (the pointer); the rest follow. A
   * `heightMm` (the 3D view's Shift drag) sets the grabbed lamp's height outright.
   */
  move: (mm: { x: number; y: number }, alt: boolean, heightMm?: number) => void;
  /** Commits the final poses as one history entry. Returns false if nothing moved. */
  end: () => boolean;
  cancel: () => void;
  moved: () => boolean;
}

const PAD = 100;
const inflate = (b: Aabb, by: number): Aabb => ({
  minX: b.minX - by,
  minY: b.minY - by,
  maxX: b.maxX + by,
  maxY: b.maxY + by,
});

/**
 * A drag of one or more lamps. The grabbed lamp snaps with the same helpers as an object (edges
 * and alignment guides of the objects near it, then the grid); the others keep their offset from
 * it. Each lamp is then placed again at its new point, so a ceiling lamp takes the height of the
 * ceiling there, a floor lamp climbs onto an object under it, and a wall lamp stays flush against
 * the nearest wall. Only the drag store changes while moving; release commits once.
 */
export function beginLampDrag(
  p: Project,
  derived: Derived,
  helpers: HelperSettings,
  selectedIds: readonly Id[],
  grabbedId: Id,
  startMm: { x: number; y: number },
): LampDrag | null {
  const ids = selectedIds.filter((id) => p.lights[id]);
  const grabbed = p.lights[grabbedId];
  if (!grabbed || !ids.includes(grabbedId)) return null;
  const env = buildPlaceEnv(p, derived);
  const [hx, hz] = lightHalf(grabbed.kind, grabbed.length);
  let latest: Record<Id, LightPose> = {};
  let didMove = false;

  return {
    moved: () => didMove,
    move: (mm, alt, heightMm) => {
      const wantX = grabbed.position.x + (mm.x - startMm.x);
      const wantZ = grabbed.position.z + (mm.y - startMm.y);
      const box: Aabb = {
        minX: wantX - hx,
        maxX: wantX + hx,
        minY: wantZ - hz,
        maxY: wantZ + hz,
      };
      const neighbours: SnapNeighbour[] = env.supportIndex.query(inflate(box, PAD)).map((id) => {
        const s = env.supports.get(id)!;
        return { box: obbBounds(s.obb), top: s.top };
      });
      // surface snap is the wall lamp's own job (it goes flush to the wall); the rest is the grid
      // and the neighbours' edges and centre lines
      const snapped = snapPosition(
        { x: wantX, z: wantZ, y: 0, halfX: hx, halfZ: hz },
        { ...helpers, surfaceSnap: false },
        neighbours,
        [],
        alt,
      );
      const dx = snapped.position.x - grabbed.position.x;
      const dz = snapped.position.z - grabbed.position.z;
      const poses: Record<Id, LightPose> = {};
      let changed = false;
      for (const id of ids) {
        const l = p.lights[id]!;
        const pose = poseFor(
          env,
          l.kind,
          l.position.x + dx,
          l.position.z + dz,
          l.yaw ?? 0,
          !alt,
          id === grabbedId ? heightMm : undefined,
        );
        poses[id] = pose;
        if (
          pose.position.x !== l.position.x ||
          pose.position.y !== l.position.y ||
          pose.position.z !== l.position.z ||
          pose.yaw !== l.yaw
        )
          changed = true;
      }
      latest = poses;
      didMove = changed;
      const guides: Guide[] = helpers.alignGuides ? snapped.guides : [];
      useDragStore.getState().setLightPoses(poses, guides);
    },
    end: () => {
      useDragStore.getState().clear();
      return didMove ? placeLights(latest) : false;
    },
    cancel: () => useDragStore.getState().clear(),
  };
}

export interface StripEndDrag {
  /** Drags the strip's end under the pointer (a plan point in mm); the far end stays put. */
  move: (mm: { x: number; y: number }, alt: boolean) => void;
  /** Commits the new length, position and lumens as one history entry. False when nothing changed. */
  end: () => boolean;
  cancel: () => void;
}

/**
 * Stretching an LED strip by one of its end handles. `sign` is +1 for the end along the strip's
 * local +x and -1 for the other. The far end stays where it is, so the strip's centre moves by
 * half the change; the length is rounded to 10 mm (Alt: 1 mm) and kept to 100 to 10000 mm, and
 * the lumens follow the length so the lumens per metre stay the same. Only the drag store changes
 * while moving; release commits once, through the same placement as any lamp move.
 */
export function beginStripEndDrag(
  p: Project,
  derived: Derived,
  id: Id,
  sign: 1 | -1,
): StripEndDrag | null {
  const l = p.lights[id];
  if (!l || l.kind !== 'strip') return null;
  const env = buildPlaceEnv(p, derived);
  const yaw = ((l.yaw ?? 0) * Math.PI) / 180;
  // the strip's local +x on the plan: the symbol is rotated by -yaw, so it is (cos yaw, -sin yaw)
  const ax = Math.cos(yaw);
  const az = -Math.sin(yaw);
  const len0 = lightLength(l);
  const farX = l.position.x - sign * ax * (len0 / 2);
  const farZ = l.position.z - sign * az * (len0 / 2);
  let latest: { pose: LightPose; length: number } | null = null;

  return {
    move: (mm, alt) => {
      const along = sign * ((mm.x - farX) * ax + (mm.y - farZ) * az);
      const step = alt ? 1 : 10;
      const length = Math.min(
        MAX_STRIP_LENGTH,
        Math.max(MIN_STRIP_LENGTH, Math.round(along / step) * step),
      );
      const pose = poseFor(
        env,
        'strip',
        farX + sign * ax * (length / 2),
        farZ + sign * az * (length / 2),
        l.yaw ?? 0,
      );
      latest = { pose, length };
      const drag = useDragStore.getState();
      drag.setLightPoses({ [id]: pose }, []);
      drag.setLightLive(id, { length });
    },
    end: () => {
      const done = latest;
      const drag = useDragStore.getState();
      drag.clear();
      drag.setLightLive(id, null);
      if (!done || done.length === len0) return false;
      return placeLights({ [id]: done.pose }, 'Set strip length', {
        [id]: { length: done.length, lumens: clampLumens((l.lumens * done.length) / len0) },
      });
    },
    cancel: () => {
      const drag = useDragStore.getState();
      drag.clear();
      drag.setLightLive(id, null);
    },
  };
}
