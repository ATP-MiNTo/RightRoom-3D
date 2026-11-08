import type { PartShape } from '@rp/schema';
import { shapeFootprint } from '@rp/geometry';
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
 * Rescales the UVs of a three.js primitive, which run 0..1 over each face, to metres so a
 * texture tiles at its real size. `scales(group)` gives the metres that one UV unit spans along
 * u and v for the triangles of that draw group.
 */
function metreUvs(g: BufferGeometry, scales: (group: number) => [number, number]): BufferGeometry {
  const uv = g.getAttribute('uv');
  const index = g.getIndex();
  if (!uv || !index) return g;
  // a vertex belongs to exactly one group in these primitives, so scaling by vertex is safe
  const done = new Uint8Array(uv.count);
  g.groups.forEach((group, n) => {
    const [su, sv] = scales(group.materialIndex ?? n);
    for (let i = group.start; i < group.start + group.count; i++) {
      const v = index.getX(i);
      if (done[v]) continue;
      done[v] = 1;
      uv.setXY(v, uv.getX(v) * su, uv.getY(v) * sv);
    }
  });
  uv.needsUpdate = true;
  return g;
}

/**
 * Geometry for a part, in metres, centred on the part origin. Mesh parts are handled elsewhere.
 * UVs are metres on every shape (1 UV unit = 1 m), like walls and floors, so a calibrated
 * texture repeats at its real size on objects.
 */
export function partGeometry(shape: PartShape): BufferGeometry | null {
  switch (shape.kind) {
    case 'box': {
      const [x, y, z] = [shape.size.x, shape.size.y, shape.size.z].map(toMetres) as [
        number,
        number,
        number,
      ];
      // three's groups run +x, -x, +y, -y, +z, -z
      return metreUvs(new BoxGeometry(x, y, z), (n) => (n < 2 ? [z, y] : n < 4 ? [x, z] : [x, y]));
    }
    case 'cylinder': {
      const r = toMetres(shape.radius);
      const h = toMetres(shape.height);
      // groups: the side (u runs round the circumference), then the two caps (a disc of diameter 2r)
      return metreUvs(new CylinderGeometry(r, r, h, 32), (n) =>
        n === 0 ? [2 * Math.PI * r, h] : [2 * r, 2 * r],
      );
    }
    case 'lshape': {
      const f = shapeFootprint(shape);
      if (f.kind !== 'polygon') return null;
      return prism(
        f.points.map((q): [number, number] => [toMetres(q.x), toMetres(q.y)]),
        toMetres(shape.size.y),
      );
    }
    case 'wedge': {
      const sx = toMetres(shape.size.x);
      const sy = toMetres(shape.size.y);
      const sz = toMetres(shape.size.z);
      const tri = new Shape([
        { x: -sx / 2, y: -sy / 2 },
        { x: sx / 2, y: -sy / 2 },
        { x: sx / 2, y: sy / 2 },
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
