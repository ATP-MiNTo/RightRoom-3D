import {
  obbBounds,
  snapPosition,
  type Aabb,
  type Guide,
  type HelperSettings,
  type SnapNeighbour,
} from '@rp/geometry';
import type { Id, Project } from '@rp/schema';
import { LIGHT_HALF } from '../lights/kinds';
import { placeLights } from '../lights/actions';
import { buildPlaceEnv, poseFor, type LightPose } from '../lights/placement';
import { useDragStore } from '../store/dragStore';
import type { Derived } from '../store/derived';

export interface LampDrag {
  /** Moves the grabbed lamp towards the plan point `mm` (the pointer); the rest follow. */
  move: (mm: { x: number; y: number }, alt: boolean) => void;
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
  const [hx, hz] = LIGHT_HALF[grabbed.kind];
  let latest: Record<Id, LightPose> = {};
  let didMove = false;

  return {
    moved: () => didMove,
    move: (mm, alt) => {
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
        const pose = poseFor(env, l.kind, l.position.x + dx, l.position.z + dz, l.yaw ?? 0, !alt);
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
