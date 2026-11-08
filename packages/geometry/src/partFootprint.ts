import type { Part, PartShape, Vec2 } from '@rp/schema';

/** A part's outline seen from above, in object-local plan coordinates (x, z). */
export type PartFootprint =
  { kind: 'circle'; cx: number; cy: number; r: number } | { kind: 'polygon'; points: Vec2[] };

const rect = (cx: number, cy: number, w: number, d: number): Vec2[] => [
  { x: cx - w / 2, y: cy - d / 2 },
  { x: cx + w / 2, y: cy - d / 2 },
  { x: cx + w / 2, y: cy + d / 2 },
  { x: cx - w / 2, y: cy + d / 2 },
];

/**
 * The footprint of a shape centred on its own origin. A cylinder is a circle, an L-shape its L
 * polygon, and every other shape its bounding rectangle. The L has its notch at +x, +z.
 */
export function shapeFootprint(shape: PartShape): PartFootprint {
  switch (shape.kind) {
    case 'cylinder':
      return { kind: 'circle', cx: 0, cy: 0, r: shape.radius };
    case 'lshape': {
      const sx = shape.size.x / 2;
      const sz = shape.size.z / 2;
      const { x: cx, y: cz } = shape.cut;
      return {
        kind: 'polygon',
        points: [
          { x: -sx, y: -sz },
          { x: sx, y: -sz },
          { x: sx, y: sz - cz },
          { x: sx - cx, y: sz - cz },
          { x: sx - cx, y: sz },
          { x: -sx, y: sz },
        ],
      };
    }
    case 'box':
    case 'wedge':
    case 'mesh':
      return { kind: 'polygon', points: rect(0, 0, shape.size.x, shape.size.z) };
  }
}

/** The part's footprint at its position in object-local space (before the object's yaw). */
export function partFootprint(part: Pick<Part, 'shape' | 'position'>): PartFootprint {
  const f = shapeFootprint(part.shape);
  const { x, z } = part.position;
  return f.kind === 'circle'
    ? { kind: 'circle', cx: f.cx + x, cy: f.cy + z, r: f.r }
    : { kind: 'polygon', points: f.points.map((p) => ({ x: p.x + x, y: p.y + z })) };
}
