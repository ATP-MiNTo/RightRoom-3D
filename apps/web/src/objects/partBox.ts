import type { Part, PartShape, Size, Vec3 } from '@rp/schema';
import { roundMm } from '@rp/units';
import type { Box3 } from '@rp/geometry';

/** Extents of a shape along x, y and z, in mm. */
export function shapeExtent(shape: PartShape): Vec3 {
  switch (shape.kind) {
    case 'cylinder':
      return { x: shape.radius * 2, y: shape.height, z: shape.radius * 2 };
    case 'box':
    case 'lshape':
    case 'wedge':
    case 'mesh':
      return shape.size;
  }
}

/** Part bounding box in object-local mm (rotation is ignored; parts are axis-aligned). */
export function partBox(part: Pick<Part, 'shape' | 'position'>): Box3 {
  const e = shapeExtent(part.shape);
  const p = part.position;
  return {
    x: { min: p.x - e.x / 2, max: p.x + e.x / 2 },
    y: { min: p.y - e.y / 2, max: p.y + e.y / 2 },
    z: { min: p.z - e.z / 2, max: p.z + e.z / 2 },
  };
}

export function unionBox(parts: readonly Pick<Part, 'shape' | 'position'>[]): Box3 | null {
  if (parts.length === 0) return null;
  const boxes = parts.map(partBox);
  const axis = (k: 'x' | 'y' | 'z') => ({
    min: Math.min(...boxes.map((b) => b[k].min)),
    max: Math.max(...boxes.map((b) => b[k].max)),
  });
  return { x: axis('x'), y: axis('y'), z: axis('z') };
}

/** Real W x D x H of an object: the union of its part boxes. */
export function objectSize(parts: readonly Pick<Part, 'shape' | 'position'>[]): Size {
  const u = unionBox(parts);
  if (!u) return { w: 0, d: 0, h: 0 };
  return {
    w: roundMm(u.x.max - u.x.min),
    d: roundMm(u.z.max - u.z.min),
    h: roundMm(u.y.max - u.y.min),
  };
}

/** A shape resized to fit new extents, keeping its kind and proportions where it has any. */
export function fitShape(shape: PartShape, ext: Vec3): PartShape {
  const size = {
    x: Math.max(1, roundMm(ext.x)),
    y: Math.max(1, roundMm(ext.y)),
    z: Math.max(1, roundMm(ext.z)),
  };
  switch (shape.kind) {
    case 'box':
    case 'wedge':
      return { ...shape, size };
    case 'mesh':
      return { ...shape, size };
    case 'cylinder':
      return {
        kind: 'cylinder',
        radius: Math.max(1, roundMm(Math.min(size.x, size.z) / 2)),
        height: size.y,
      };
    case 'lshape': {
      // the arms keep their thickness; only the notch grows or shrinks with the bounding size
      const armX = shape.size.x - shape.cut.x;
      const armZ = shape.size.z - shape.cut.y;
      return {
        kind: 'lshape',
        size,
        cut: {
          x: clampCut(size.x - armX, size.x),
          y: clampCut(size.z - armZ, size.z),
        },
      };
    }
  }
}

const clampCut = (cut: number, size: number): number =>
  Math.max(1, Math.min(size - 1, roundMm(cut)));

/** Which arm of an L-shape: the one running along the plan's vertical (z) or horizontal (x) axis. */
export type LArm = 'vertical' | 'horizontal';

/** Arm thicknesses of an L-shape: the vertical arm's width in x and the horizontal arm's depth in z. */
export function lArms(shape: Extract<PartShape, { kind: 'lshape' }>): {
  vertical: number;
  horizontal: number;
} {
  return { vertical: shape.size.x - shape.cut.x, horizontal: shape.size.z - shape.cut.y };
}

/**
 * The L-shape with one arm set to `mm` thick, or null when that is under 1 mm or not less than
 * the size on that axis.
 */
export function withLArm(
  shape: Extract<PartShape, { kind: 'lshape' }>,
  arm: LArm,
  mm: number,
): PartShape | null {
  const along = arm === 'vertical' ? shape.size.x : shape.size.z;
  const thickness = roundMm(mm);
  if (thickness < 1 || thickness >= along) return null;
  const cut =
    arm === 'vertical'
      ? { ...shape.cut, x: along - thickness }
      : { ...shape.cut, y: along - thickness };
  return { ...shape, cut };
}
