import { Euler, Matrix4, Quaternion, Vector3, type Vector3Tuple } from 'three';
import type { Rot3, Vec3 } from '@rp/schema';
import { toMetres } from '@rp/units';

const IDENTITY: Vector3Tuple = [1, 1, 1];
const MIRROR_X: Vector3Tuple = [-1, 1, 1];

/** Scale of the group that holds an object's parts: a reflection across local x = 0 when mirrored. */
export const mirrorScale = (mirrorX: boolean): Vector3Tuple => (mirrorX ? MIRROR_X : IDENTITY);

/**
 * Orientation of an object: tilt about x, swivel about y and pivot about z, composed 'YXZ' so
 * the swivel turns about the world vertical after the lean. The mirror reflects the parts
 * across local x = 0 before this rotation, which turns a lean about z the other way, so a
 * mirrored object negates its pivot to look like the reflection of the unmirrored one.
 */
export function objectEuler(rotation: Rot3, mirrorX: boolean): Euler {
  const rad = Math.PI / 180;
  return new Euler(
    rotation.x * rad,
    rotation.y * rad,
    (mirrorX ? -rotation.z : rotation.z) * rad,
    'YXZ',
  );
}

/**
 * Object-local to world transform in metres: translate, then the orientation, with the mirror
 * applied to the parts first. ObjectMesh renders with the same steps.
 */
export function objectMatrix(position: Vec3, rotation: Rot3, mirrorX: boolean): Matrix4 {
  return new Matrix4().compose(
    new Vector3(toMetres(position.x), toMetres(position.y), toMetres(position.z)),
    new Quaternion().setFromEuler(objectEuler(rotation, mirrorX)),
    new Vector3(...mirrorScale(mirrorX)),
  );
}
