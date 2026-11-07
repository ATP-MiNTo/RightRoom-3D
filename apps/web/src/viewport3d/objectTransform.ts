import { Matrix4, Quaternion, Vector3, type Vector3Tuple } from 'three';
import type { Vec3 } from '@rp/schema';
import { toMetres } from '@rp/units';

const IDENTITY: Vector3Tuple = [1, 1, 1];
const MIRROR_X: Vector3Tuple = [-1, 1, 1];
const UP = new Vector3(0, 1, 0);

/** Scale of the group that holds an object's parts: a reflection across local x = 0 when mirrored. */
export const mirrorScale = (mirrorX: boolean): Vector3Tuple => (mirrorX ? MIRROR_X : IDENTITY);

/**
 * Object-local to world transform in metres: translate, then yaw about +y, then the mirror
 * applied to the parts first. ObjectMesh renders with the same three steps.
 */
export function objectMatrix(position: Vec3, yawDeg: number, mirrorX: boolean): Matrix4 {
  return new Matrix4().compose(
    new Vector3(toMetres(position.x), toMetres(position.y), toMetres(position.z)),
    new Quaternion().setFromAxisAngle(UP, (yawDeg * Math.PI) / 180),
    new Vector3(...mirrorScale(mirrorX)),
  );
}
