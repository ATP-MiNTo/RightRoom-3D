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
      const old = shape.size;
      return {
        kind: 'lshape',
        size,
        cut: {
          x: Math.min(size.x - 1, roundMm((shape.cut.x * size.x) / old.x)),
          y: Math.min(size.z - 1, roundMm((shape.cut.y * size.z) / old.z)),
        },
      };
    }
  }
}
