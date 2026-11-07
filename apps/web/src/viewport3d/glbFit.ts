import type { Vec3 } from '@rp/schema';
import { toMetres } from '@rp/units';

/** Size and centre of a model's own bounding box, in the model's units (metres). */
export interface ModelBounds {
  size: Vec3;
  centre: Vec3;
}

export interface GlbFit {
  scale: [number, number, number];
  /** Offset applied inside the scaled group so the model's centre sits on the part origin. */
  offset: [number, number, number];
}

const ratio = (target: number, model: number): number => (model > 0 ? toMetres(target) / model : 1);

/**
 * Scale that stretches a model's bounds to the part size in mm, and the offset that centres it.
 * Mirroring flips the sign of the x scale; the centring offset stays in model space.
 */
export function glbFit(bounds: ModelBounds, size: Vec3, mirror: boolean): GlbFit {
  const kx = ratio(size.x, bounds.size.x);
  return {
    scale: [mirror ? -kx : kx, ratio(size.y, bounds.size.y), ratio(size.z, bounds.size.z)],
    offset: [-bounds.centre.x, -bounds.centre.y, -bounds.centre.z],
  };
}
