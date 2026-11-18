import earcut from 'earcut';
import type { Vec2, Vec3 } from '@rp/schema';
import { toMetres } from '@rp/units';
import type { Bulkhead } from './ceilings';
import type { Poly } from './types';

/** Buffers in metres, ready to hand to three.js. UVs are world-aligned metres. */
export interface MeshData {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

/** The six sides of a box, named by the axis they face along. */
export type BoxFace = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';
export const BOX_FACES: readonly BoxFace[] = ['+y', '-y', '+x', '-x', '+z', '-z'];

/** Key of the group that holds surfaces with no material applied. */
export const NO_MATERIAL = 'none';

export class MeshBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private idx: number[] = [];

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  /** Four corners (mm, counter-clockwise seen from the front) with one normal. */
  quad(c: [Vec3, Vec3, Vec3, Vec3], normal: Vec3, uv: [number, number][]): void {
    const base = this.vertexCount;
    c.forEach((p, i) => {
      this.pos.push(toMetres(p.x), toMetres(p.y), toMetres(p.z));
      this.nor.push(normal.x, normal.y, normal.z);
      this.uv.push(uv[i]![0], uv[i]![1]);
    });
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** A box; `faces` limits which sides are emitted (all six by default). */
  box(min: Vec3, max: Vec3, faces?: readonly BoxFace[]): void {
    const on = (f: BoxFace) => !faces || faces.includes(f);
    const { x: x0, y: y0, z: z0 } = min;
    const { x: x1, y: y1, z: z1 } = max;
    const m = toMetres;
    const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
    // +y
    if (on('+y'))
      this.quad([v(x0, y1, z1), v(x1, y1, z1), v(x1, y1, z0), v(x0, y1, z0)], v(0, 1, 0), [
        [m(x0), m(z1)],
        [m(x1), m(z1)],
        [m(x1), m(z0)],
        [m(x0), m(z0)],
      ]);
    // -y
    if (on('-y'))
      this.quad([v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1)], v(0, -1, 0), [
        [m(x0), m(z0)],
        [m(x1), m(z0)],
        [m(x1), m(z1)],
        [m(x0), m(z1)],
      ]);
    // +x
    if (on('+x'))
      this.quad([v(x1, y0, z1), v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1)], v(1, 0, 0), [
        [m(z1), m(y0)],
        [m(z0), m(y0)],
        [m(z0), m(y1)],
        [m(z1), m(y1)],
      ]);
    // -x
    if (on('-x'))
      this.quad([v(x0, y0, z0), v(x0, y0, z1), v(x0, y1, z1), v(x0, y1, z0)], v(-1, 0, 0), [
        [m(z0), m(y0)],
        [m(z1), m(y0)],
        [m(z1), m(y1)],
        [m(z0), m(y1)],
      ]);
    // +z
    if (on('+z'))
      this.quad([v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1)], v(0, 0, 1), [
        [m(x0), m(y0)],
        [m(x1), m(y0)],
        [m(x1), m(y1)],
        [m(x0), m(y1)],
      ]);
    // -z
    if (on('-z'))
      this.quad([v(x1, y0, z0), v(x0, y0, z0), v(x0, y1, z0), v(x1, y1, z0)], v(0, 0, -1), [
        [m(x1), m(y0)],
        [m(x0), m(y0)],
        [m(x0), m(y1)],
        [m(x1), m(y1)],
      ]);
  }

  /** Flat polygon at height `y` (mm); plan y becomes world z. */
  polygon(poly: Poly, y: number, facing: 'up' | 'down'): void {
    const flat = poly.flatMap((p) => [p.x, p.y]);
    const tri = earcut(flat, undefined, 2);
    const base = this.vertexCount;
    for (const p of poly) {
      this.pos.push(toMetres(p.x), toMetres(y), toMetres(p.y));
      this.nor.push(0, facing === 'up' ? 1 : -1, 0);
      this.uv.push(toMetres(p.x), toMetres(p.y));
    }
    // Earcut normalises ring orientation, so orient each triangle by its own normal.
    for (let i = 0; i < tri.length; i += 3) {
      const ia = tri[i]!;
      const ib = tri[i + 1]!;
      const ic = tri[i + 2]!;
      const a = poly[ia]!;
      const b = poly[ib]!;
      const c = poly[ic]!;
      const ny = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y);
      const faceUp = ny > 0;
      if (faceUp === (facing === 'up')) this.idx.push(ia + base, ib + base, ic + base);
      else this.idx.push(ia + base, ic + base, ib + base);
    }
  }

  /** Vertical quad from low to high; the front face looks along `normal`. */
  bulkhead(b: Bulkhead): void {
    const lo = b.lowMm;
    const hi = b.highMm;
    const nx = b.normal.x;
    const nz = b.normal.y;
    // Order the ends so the quad is counter-clockwise seen from the normal's side.
    const [p, q] = nx * (b.b.y - b.a.y) - nz * (b.b.x - b.a.x) > 0 ? [b.b, b.a] : [b.a, b.b];
    const len = toMetres(Math.hypot(q.x - p.x, q.y - p.y));
    this.quad(
      [
        { x: p.x, y: lo, z: p.y },
        { x: q.x, y: lo, z: q.y },
        { x: q.x, y: hi, z: q.y },
        { x: p.x, y: hi, z: p.y },
      ],
      { x: nx, y: 0, z: nz },
      [
        [0, toMetres(lo)],
        [len, toMetres(lo)],
        [len, toMetres(hi)],
        [0, toMetres(hi)],
      ],
    );
  }

  build(): MeshData {
    return {
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.nor),
      uvs: new Float32Array(this.uv),
      indices: new Uint32Array(this.idx),
    };
  }
}

export function boxMesh(min: Vec3, max: Vec3): MeshData {
  const b = new MeshBuilder();
  b.box(min, max);
  return b.build();
}

export function polygonMesh(poly: Poly, y: number, facing: 'up' | 'down'): MeshData {
  const b = new MeshBuilder();
  b.polygon(poly, y, facing);
  return b.build();
}

export function bulkheadMesh(bulk: Bulkhead): MeshData {
  const b = new MeshBuilder();
  b.bulkhead(bulk);
  return b.build();
}

export function mergeMesh(parts: readonly MeshData[]): MeshData {
  const vertexTotal = parts.reduce((s, p) => s + p.positions.length / 3, 0);
  const indexTotal = parts.reduce((s, p) => s + p.indices.length, 0);
  const out: MeshData = {
    positions: new Float32Array(vertexTotal * 3),
    normals: new Float32Array(vertexTotal * 3),
    uvs: new Float32Array(vertexTotal * 2),
    indices: new Uint32Array(indexTotal),
  };
  let v = 0;
  let i = 0;
  for (const p of parts) {
    out.positions.set(p.positions, v * 3);
    out.normals.set(p.normals, v * 3);
    out.uvs.set(p.uvs, v * 2);
    for (let k = 0; k < p.indices.length; k++) out.indices[i + k] = p.indices[k]! + v;
    v += p.positions.length / 3;
    i += p.indices.length;
  }
  return out;
}

export const isEmptyMesh = (m: MeshData): boolean => m.indices.length === 0;

export function meshArea(m: MeshData): number {
  let area = 0;
  const p = m.positions;
  for (let i = 0; i < m.indices.length; i += 3) {
    const a = m.indices[i]! * 3;
    const b = m.indices[i + 1]! * 3;
    const c = m.indices[i + 2]! * 3;
    const ux = p[b]! - p[a]!;
    const uy = p[b + 1]! - p[a + 1]!;
    const uz = p[b + 2]! - p[a + 2]!;
    const vx = p[c]! - p[a]!;
    const vy = p[c + 1]! - p[a + 1]!;
    const vz = p[c + 2]! - p[a + 2]!;
    area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return area;
}

export type { Vec2 };
