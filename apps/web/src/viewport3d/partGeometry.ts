import type { PartShape } from '@rp/schema';
import { toMetres } from '@rp/units';
import { BoxGeometry, CylinderGeometry, ExtrudeGeometry, Shape, type BufferGeometry } from 'three';

/** Extrudes a plan-view shape (x, z) upwards by `height`, centred on the origin. */
function prism(points: [number, number][], height: number): BufferGeometry {
  // Shape lives in XY; after rotating -90 degrees about X, shape y becomes -z.
  const shape = new Shape(points.map(([x, z]) => ({ x, y: -z }) as never));
  shape.closePath();
  const g = new ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -height / 2, 0);
  return g;
}

/**
 * Geometry for a part, in metres, centred on the part origin. `flipX` reflects the shape across
 * its x = 0 plane. Mesh parts are handled elsewhere.
 */
export function partGeometry(shape: PartShape, flipX = false): BufferGeometry | null {
  const side = flipX ? -1 : 1;
  switch (shape.kind) {
    case 'box':
      return new BoxGeometry(
        toMetres(shape.size.x),
        toMetres(shape.size.y),
        toMetres(shape.size.z),
      );
    case 'cylinder':
      return new CylinderGeometry(
        toMetres(shape.radius),
        toMetres(shape.radius),
        toMetres(shape.height),
        32,
      );
    case 'lshape': {
      const sx = toMetres(shape.size.x);
      const sz = toMetres(shape.size.z);
      const cx = toMetres(shape.cut.x);
      const cz = toMetres(shape.cut.y);
      return prism(
        [
          [(-sx / 2) * side, -sz / 2],
          [(sx / 2) * side, -sz / 2],
          [(sx / 2) * side, sz / 2 - cz],
          [(sx / 2 - cx) * side, sz / 2 - cz],
          [(sx / 2 - cx) * side, sz / 2],
          [(-sx / 2) * side, sz / 2],
        ],
        toMetres(shape.size.y),
      );
    }
    case 'wedge': {
      const sx = toMetres(shape.size.x);
      const sy = toMetres(shape.size.y);
      const sz = toMetres(shape.size.z);
      const tri = new Shape([
        { x: (-sx / 2) * side, y: -sy / 2 },
        { x: (sx / 2) * side, y: -sy / 2 },
        { x: (sx / 2) * side, y: sy / 2 },
      ] as never);
      tri.closePath();
      const g = new ExtrudeGeometry(tri, { depth: sz, bevelEnabled: false });
      g.translate(0, 0, -sz / 2);
      return g;
    }
    case 'mesh':
      return null;
  }
}
