import { Plane, Vector3, type Object3D, type Ray, type Raycaster } from 'three';
import type { Id } from '@rp/schema';

const MM = 1000;
const UP = new Vector3(0, 1, 0);

/**
 * Where a pointer ray meets the horizontal plane at `elevationMm`, as a plan point in mm. World
 * z is plan y. Null when the ray runs parallel to the plane or meets it behind the camera.
 */
export function rayToFloor(ray: Ray, elevationMm: number): { x: number; y: number } | null {
  const hit = ray.intersectPlane(new Plane(UP, -elevationMm / MM), new Vector3());
  return hit ? { x: hit.x * MM, y: hit.z * MM } : null;
}

/**
 * Elevation in mm for a pointer ray while the object is dragged for height. The ray is
 * intersected with the vertical plane through the grab point (metres) that faces the camera, and
 * the rise of the hit above the grab point is added to the elevation the drag started from.
 * Null when the camera looks straight down, or the ray runs parallel to the plane.
 */
export function elevationFromRay(
  ray: Ray,
  grab: Vector3,
  cameraDirection: Vector3,
  startElevationMm: number,
): number | null {
  const normal = new Vector3(cameraDirection.x, 0, cameraDirection.z);
  if (normal.lengthSq() < 1e-8) return null;
  normal.normalize();
  const plane = new Plane().setFromNormalAndCoplanarPoint(normal, grab);
  const hit = ray.intersectPlane(plane, new Vector3());
  return hit ? startElevationMm + (hit.y - grab.y) * MM : null;
}

/**
 * The nearest object under the raycaster, with the world point hit. Groups that are no longer
 * in the scene (a hidden object keeps its entry) are skipped.
 */
export function pickObject(
  raycaster: Raycaster,
  groups: ReadonlyMap<Id, Object3D>,
): { id: Id; point: Vector3 } | null {
  let best: { id: Id; point: Vector3; distance: number } | null = null;
  for (const [id, group] of groups) {
    if (!group.parent) continue;
    group.updateWorldMatrix(true, true);
    const hit = raycaster.intersectObject(group, true)[0];
    if (hit && (!best || hit.distance < best.distance))
      best = { id, point: hit.point.clone(), distance: hit.distance };
  }
  return best ? { id: best.id, point: best.point } : null;
}
