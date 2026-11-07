import type { SceneObject } from '@rp/schema';

export type ObjectClearance = NonNullable<SceneObject['clearance']>;

/**
 * Clearance as it lies in the plan's object frame. Mirroring reflects the object across its local
 * x = 0 plane, so the left and right clearances trade sides; front and back stay put.
 */
export function planClearance(c: ObjectClearance, mirrorX: boolean | undefined): ObjectClearance {
  return mirrorX ? { front: c.front, back: c.back, left: c.right, right: c.left } : c;
}
