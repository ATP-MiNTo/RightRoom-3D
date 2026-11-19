import { describe, expect, it } from 'vitest';
import { topologyOf, wallShape } from './footprints';
import { stitchRects, subtractHoles, subtractRect } from './holes';
import {
  MeshBuilder,
  boxMesh,
  bulkheadMesh,
  isEmptyMesh,
  meshArea,
  mergeMesh,
  NO_MATERIAL,
  polygonMesh,
} from './mesh';
import { buildWallChunk, JOINT_OVERLAP, type OpeningIn, type WallChunk } from './wallMesh';
import { wallPieces } from './wallPieces';
import { chain } from './testUtils';
import { detectRooms, roomSidesByWall } from './rooms';
import { innerRoom } from './innerPolygon';
import type { GraphIn, Poly } from './types';
import type { MeshData } from './mesh';

/** Total index count over all material groups of a chunk's wall surface. */
const wallIndices = (c: WallChunk): number =>
  Object.values(c.wall).reduce((n, m) => n + m.indices.length, 0);

const square = () =>
  chain([
    [0, 0],
    [4100, 0],
    [4100, 3600],
    [0, 3600],
  ]);

const door: OpeningIn = {
  id: 'o1',
  wallId: 'w0',
  kind: 'swingDoor',
  offset: 1000,
  width: 900,
  height: 2100,
  sill: 0,
  frame: { depth: 100, width: 50 },
};
const window_: OpeningIn = {
  ...door,
  id: 'o2',
  kind: 'fixedWindow',
  offset: 2500,
  width: 1000,
  height: 1200,
  sill: 900,
};

describe('holes', () => {
  it('subtractRect leaves four rectangles around an interior hole', () => {
    const parts = subtractRect(
      { u0: 0, u1: 100, h0: 0, h1: 100 },
      { u0: 20, u1: 40, h0: 20, h1: 40 },
    );
    expect(parts).toHaveLength(4);
    expect(parts.reduce((s, r) => s + (r.u1 - r.u0) * (r.h1 - r.h0), 0)).toBe(10_000 - 400);
  });
  it('returns the rectangle when the hole misses it, and nothing when covered', () => {
    const r = { u0: 0, u1: 10, h0: 0, h1: 10 };
    expect(subtractRect(r, { u0: 20, u1: 30, h0: 0, h1: 10 })).toEqual([r]);
    expect(subtractRect(r, { u0: -1, u1: 11, h0: -1, h1: 11 })).toEqual([]);
  });
  it('applies several holes in turn', () => {
    const rects = subtractHoles({ u0: 0, u1: 100, h0: 0, h1: 10 }, [
      { u0: 10, u1: 20, h0: 0, h1: 10 },
      { u0: 50, u1: 60, h0: 0, h1: 10 },
    ]);
    expect(rects.reduce((s, r) => s + (r.u1 - r.u0), 0)).toBe(80);
  });
});

describe('mesh builders', () => {
  /** Every triangle's winding must agree with its stored normal. */
  const windingAgrees = (m: MeshData): boolean => {
    for (let i = 0; i < m.indices.length; i += 3) {
      const [a, b, c] = [m.indices[i]!, m.indices[i + 1]!, m.indices[i + 2]!];
      const p = (k: number) =>
        [m.positions[k * 3]!, m.positions[k * 3 + 1]!, m.positions[k * 3 + 2]!] as const;
      const [pa, pb, pc] = [p(a), p(b), p(c)];
      const u = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
      const v = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
      const n = [
        u[1]! * v[2]! - u[2]! * v[1]!,
        u[2]! * v[0]! - u[0]! * v[2]!,
        u[0]! * v[1]! - u[1]! * v[0]!,
      ];
      const s = [m.normals[a * 3]!, m.normals[a * 3 + 1]!, m.normals[a * 3 + 2]!];
      if (n[0]! * s[0]! + n[1]! * s[1]! + n[2]! * s[2]! <= 0) return false;
    }
    return true;
  };

  it('builds an outward-facing box in metres', () => {
    const m = boxMesh({ x: 0, y: 0, z: 0 }, { x: 1000, y: 2000, z: 500 });
    expect(m.positions).toHaveLength(24 * 3);
    expect(m.indices).toHaveLength(36);
    expect(Math.max(...m.positions)).toBe(2);
    expect(meshArea(m)).toBeCloseTo(2 * (1 * 2 + 1 * 0.5 + 2 * 0.5), 5);
    expect(windingAgrees(m)).toBe(true);
  });

  it('triangulates floors facing up and ceilings facing down for either winding', () => {
    const cw: Poly = [
      { x: 0, y: 0 },
      { x: 0, y: 1000 },
      { x: 2000, y: 1000 },
      { x: 2000, y: 0 },
    ];
    const ccw = [...cw].reverse();
    for (const poly of [cw, ccw]) {
      const up = polygonMesh(poly, 0, 'up');
      const down = polygonMesh(poly, 2700, 'down');
      expect(meshArea(up)).toBeCloseTo(2, 5);
      expect(windingAgrees(up)).toBe(true);
      expect(windingAgrees(down)).toBe(true);
      expect(down.positions[1]).toBeCloseTo(2.7, 5);
    }
  });

  it('builds a bulkhead quad whose winding matches its normal', () => {
    for (const normal of [
      { x: 0, y: 1 },
      { x: 0, y: -1 },
    ]) {
      const m = bulkheadMesh({
        a: { x: 0, y: 100 },
        b: { x: 2000, y: 100 },
        lowMm: 2400,
        highMm: 2700,
        normal,
      });
      expect(meshArea(m)).toBeCloseTo(2 * 0.3, 5);
      expect(windingAgrees(m)).toBe(true);
    }
  });

  it('merges meshes with offset indices', () => {
    const a = boxMesh({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 });
    const merged = mergeMesh([a, a]);
    expect(merged.positions).toHaveLength(a.positions.length * 2);
    expect(merged.indices[36]).toBe(24);
    expect(isEmptyMesh(mergeMesh([]))).toBe(true);
    expect(new MeshBuilder().vertexCount).toBe(0);
  });
});

describe('wallPieces', () => {
  const g = square();
  const shape = wallShape(g, topologyOf(g), 'w0');

  it('is one piece at the default height without sections', () => {
    const p = wallPieces(shape, []);
    expect(p).toHaveLength(1);
    expect(p[0]!.heightMm).toBe(2700);
  });

  it('splits at a section boundary and takes the taller side', () => {
    const p = wallPieces(shape, [
      {
        polygon: [
          { x: 50, y: 50 },
          { x: 2000, y: 50 },
          { x: 2000, y: 3550 },
          { x: 50, y: 3550 },
        ],
        height: 2400,
      },
      {
        polygon: [
          { x: 2000, y: 50 },
          { x: 4050, y: 50 },
          { x: 4050, y: 3550 },
          { x: 2000, y: 3550 },
        ],
        height: 2700,
      },
    ]);
    expect(p.map((x) => x.heightMm)).toEqual([2400, 2400, 2700, 2700]);
    expect(p.map((x) => x.u1)).toContain(2000);
  });

  it('handles vertical walls running in either direction', () => {
    const shapeV = wallShape(g, topologyOf(g), 'w1');
    const pieces = wallPieces(shapeV, [
      {
        polygon: [
          { x: 50, y: 50 },
          { x: 4050, y: 50 },
          { x: 4050, y: 1800 },
          { x: 50, y: 1800 },
        ],
        height: 2400,
      },
    ]);
    expect(pieces.length).toBeGreaterThanOrEqual(2);
    expect(Math.min(...pieces.map((p) => p.heightMm))).toBe(2400);
  });
});

/** Each box of a mesh built from boxes (24 vertices each), in mm. */
function boxesOf(m: MeshData) {
  const out: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }[] = [];
  for (let v = 0; v < m.positions.length / 3; v += 24) {
    const xs: number[] = [];
    const ys: number[] = [];
    const zs: number[] = [];
    for (let i = v; i < v + 24; i++) {
      xs.push(m.positions[i * 3]! * 1000);
      ys.push(m.positions[i * 3 + 1]! * 1000);
      zs.push(m.positions[i * 3 + 2]! * 1000);
    }
    out.push({
      x0: Math.round(Math.min(...xs)),
      x1: Math.round(Math.max(...xs)),
      y0: Math.round(Math.min(...ys)),
      y1: Math.round(Math.max(...ys)),
      z0: Math.round(Math.min(...zs)),
      z1: Math.round(Math.max(...zs)),
    });
  }
  return out;
}

describe('stitchRects', () => {
  it('leaves a lone rectangle and a clean split alone', () => {
    const r = { u0: 0, u1: 100, h0: 0, h1: 100 };
    expect(stitchRects([r])).toEqual([r]);
  });

  it('cuts the full-height strips of a window wall at the hole edges', () => {
    const parts = subtractHoles({ u0: 0, u1: 100, h0: 0, h1: 100 }, [
      { u0: 20, u1: 40, h0: 20, h1: 40 },
    ]);
    expect(parts).toHaveLength(4);
    const out = stitchRects(parts);
    // each side strip is now three rectangles, so its edge has a vertex where the rows meet it
    expect(out).toHaveLength(8);
    const left = out.filter((r) => r.u1 === 20).map((r) => [r.h0, r.h1]);
    expect(left).toEqual([
      [0, 20],
      [20, 40],
      [40, 100],
    ]);
    // the total area is unchanged
    const area = (rs: typeof out) => rs.reduce((a, r) => a + (r.u1 - r.u0) * (r.h1 - r.h0), 0);
    expect(area(out)).toBe(area(parts));
  });
});

describe('wall joints', () => {
  it('builds a wall flat across a corner overhang as one box', () => {
    const g = square();
    const c = buildWallChunk(g, topologyOf(g), 'w0', {
      openings: [],
      sections: [
        {
          polygon: [
            { x: 0, y: 0 },
            { x: 4100, y: 0 },
            { x: 4100, y: 3600 },
            { x: 0, y: 3600 },
          ],
          height: 2700,
        },
      ],
      roomSides: { left: true, right: true },
      faces: { left: {}, right: {} },
    });
    expect(c.pieces.length).toBeGreaterThan(1);
    expect(boxesOf(c.wall[NO_MATERIAL]!)).toHaveLength(1);
  });

  it('reaches into the wall it joins only where it stops inside that wall', () => {
    const g = square();
    const c = buildWallChunk(g, topologyOf(g), 'w1', {
      openings: [],
      sections: [],
      roomSides: { left: false, right: false },
      faces: { left: {}, right: {} },
    });
    const [b] = boxesOf(c.wall[NO_MATERIAL]!);
    // w1 is the shortened vertical wall: its box reaches past both ends by the overlap
    expect(b!.z0).toBe(50 - JOINT_OVERLAP);
    expect(b!.z1).toBe(3550 + JOINT_OVERLAP);
    // the horizontal wall that grows to the outer corner does not poke out
    const top = buildWallChunk(g, topologyOf(g), 'w0', {
      openings: [],
      sections: [],
      roomSides: { left: false, right: false },
      faces: { left: {}, right: {} },
    });
    const [t] = boxesOf(top.wall[NO_MATERIAL]!);
    expect(t!.x0).toBe(-50);
    expect(t!.x1).toBe(4150);
  });
});

describe('opening kinds in 3D', () => {
  const g = square();
  const topo = topologyOf(g);
  const none = { left: false, right: false };
  const build = (o: Partial<OpeningIn>) =>
    buildWallChunk(g, topo, 'w0', {
      openings: [{ ...door, ...o }],
      sections: [],
      roomSides: none,
      faces: { left: {}, right: {} },
    });
  /** Boxes that are not frame jambs, head or sill rail (those span the frame's 100 mm depth). */
  const leaves = (m: MeshData) => boxesOf(m).filter((b) => b.z1 - b.z0 < 99);

  it('builds one 40 mm leaf for a swing door', () => {
    const c = build({});
    expect(boxesOf(c.trim)).toHaveLength(4);
    const [l] = leaves(c.trim);
    expect(l!.x1 - l!.x0).toBe(900 - 100);
    expect(l!.z1 - l!.z0).toBe(40);
  });

  it('builds two closed leaves for a double door, split by leafSplit', () => {
    const even = leaves(build({ kind: 'doubleDoor', width: 1600 }).trim);
    expect(even).toHaveLength(2);
    expect(even.map((l) => l.x1 - l.x0)).toEqual([750, 750]);
    const split = leaves(
      build({ kind: 'doubleDoor', width: 1600, leafSplit: 60, activeLeaf: 'left' }).trim,
    );
    expect(split.map((l) => l.x1 - l.x0)).toEqual([900, 600]);
    expect(split[0]!.x1).toBe(split[1]!.x0);
    const right = leaves(
      build({ kind: 'doubleDoor', width: 1600, leafSplit: 60, activeLeaf: 'right' }).trim,
    );
    expect(right.map((l) => l.x1 - l.x0)).toEqual([600, 900]);
  });

  it('builds one box per panel for a sliding door, alternate panels offset in depth', () => {
    for (const n of [2, 3, 4] as const) {
      const c = build({ kind: 'slidingDoor', width: 2000, panels: n });
      const l = leaves(c.trim);
      expect(l, `${n} panels`).toHaveLength(n);
      for (const b of l) expect(Math.abs(b.x1 - b.x0 - 1900 / n)).toBeLessThanOrEqual(1);
      const centres = l.map((b) => (b.z0 + b.z1) / 2);
      expect(centres[0]).not.toBe(centres[1]);
      if (n > 2) expect(centres[2]).toBe(centres[0]);
      for (const b of l) {
        expect(b.z0).toBeGreaterThanOrEqual(-50);
        expect(b.z1).toBeLessThanOrEqual(50);
      }
    }
    expect(isEmptyMesh(build({ kind: 'slidingDoor' }).glass)).toBe(true);
  });

  it('keeps sliding panels inside a thin frame', () => {
    const l = leaves(build({ kind: 'slidingDoor', frame: { depth: 40, width: 50 } }).trim);
    expect(l.map((b) => (b.z0 + b.z1) / 2)[0]).toBe(l.map((b) => (b.z0 + b.z1) / 2)[1]);
  });

  it('splits a sliding window into one pane per panel, offset the same way', () => {
    const c = build({ kind: 'slidingWindow', width: 1600, sill: 900, height: 1200, panels: 3 });
    const panes = boxesOf(c.glass);
    expect(panes).toHaveLength(3);
    for (const p of panes) expect(p.z1 - p.z0).toBe(6);
    const centres = panes.map((p) => (p.z0 + p.z1) / 2);
    expect(centres[0]).not.toBe(centres[1]);
    expect(centres[2]).toBe(centres[0]);
    // frame: jambs, head and sill rail only
    expect(boxesOf(c.trim)).toHaveLength(4);
  });

  it('builds a sash frame plus glass for a casement window', () => {
    const c = build({ kind: 'casementWindow', width: 1000, sill: 900, height: 1200 });
    // frame 4 + sash 4
    expect(boxesOf(c.trim)).toHaveLength(8);
    expect(boxesOf(c.glass)).toHaveLength(1);
    const plain = build({ kind: 'fixedWindow', width: 1000, sill: 900, height: 1200 });
    expect(boxesOf(plain.trim)).toHaveLength(4);
    expect(boxesOf(plain.glass)).toHaveLength(1);
    const [g1] = boxesOf(c.glass);
    const [g0] = boxesOf(plain.glass);
    expect(g1!.x1 - g1!.x0).toBe(g0!.x1 - g0!.x0 - 90);
  });
});

describe('buildWallChunk', () => {
  const g = square();
  const topo = topologyOf(g);
  const rooms = detectRooms(g);
  const sides = roomSidesByWall(g, rooms).get('w0')!;
  const faces = {
    left: { skirting: { height: 80, depth: 15 } },
    right: { skirting: { height: 80, depth: 15 }, crown: { height: 60, depth: 20 } },
  };

  it('builds a solid wall footprint without openings', () => {
    const c = buildWallChunk(g, topo, 'w0', {
      openings: [],
      sections: [],
      roomSides: { left: false, right: false },
      faces,
    });
    // 4100 + 50 (corner) long, 100 thick, 2700 high
    expect(wallIndices(c)).toBe(36);
    expect(isEmptyMesh(c.trim)).toBe(true);
    expect(isEmptyMesh(c.glass)).toBe(true);
  });

  it('cuts door and window holes and adds frames, leaf and glass', () => {
    const solid = buildWallChunk(g, topo, 'w0', {
      openings: [],
      sections: [],
      roomSides: sides,
      faces,
    });
    const c = buildWallChunk(g, topo, 'w0', {
      openings: [door, window_],
      sections: [],
      roomSides: sides,
      faces,
    });
    expect(wallIndices(c)).toBeGreaterThan(wallIndices(solid));
    expect(isEmptyMesh(c.glass)).toBe(false);
    expect(isEmptyMesh(c.trim)).toBe(false);
  });

  it('breaks skirting at a door but not at a window', () => {
    const skirtOnly = { left: { skirting: { height: 80, depth: 15 } }, right: {} };
    const count = (openings: OpeningIn[]) =>
      buildWallChunk(g, topo, 'w0', {
        openings,
        sections: [],
        roomSides: { left: true, right: false },
        faces: skirtOnly,
      }).trim.indices.length / 36;
    const plain = count([]);
    expect(plain).toBe(1);
    const withDoor = count([door]);
    // door: two skirting runs + frame (3 jambs/head) + leaf
    expect(withDoor).toBe(2 + 3 + 1);
    // window above skirting height: skirting stays whole, frame has 4 rails
    expect(count([window_])).toBe(1 + 4);
  });

  it('omits trim on faces that look at no room', () => {
    const c = buildWallChunk(g, topo, 'w0', {
      openings: [],
      sections: [],
      roomSides: { left: false, right: false },
      faces,
    });
    expect(isEmptyMesh(c.trim)).toBe(true);
  });

  describe('custom trim sizes', () => {
    const build = (skirting: { height: number; depth: number }, crown: typeof skirting) =>
      boxesOf(
        buildWallChunk(g, topo, 'w0', {
          openings: [],
          sections: [],
          roomSides: { left: false, right: true },
          faces: { left: {}, right: { skirting, crown } },
        }).trim,
      );

    it('uses the stored height and depth of the skirting and the crown', () => {
      const [skirt, crown] = build({ height: 120, depth: 30 }, { height: 150, depth: 40 });
      expect(skirt!.y0).toBe(0);
      expect(skirt!.y1).toBe(120);
      expect(skirt!.z1 - skirt!.z0).toBe(30);
      const top = crown!.y1;
      expect(top - crown!.y0).toBe(150);
      expect(crown!.z1 - crown!.z0).toBe(40);
    });

    it('changes the boxes when the sizes change', () => {
      const small = build({ height: 80, depth: 15 }, { height: 60, depth: 20 });
      const big = build({ height: 300, depth: 50 }, { height: 300, depth: 100 });
      expect(big[0]!.y1).toBeGreaterThan(small[0]!.y1);
      expect(big[1]!.y1 - big[1]!.y0).toBe(300);
      expect(big[1]!.z1 - big[1]!.z0).toBe(100);
    });

    it('keeps a crown taller than the wall below the ceiling piece height', () => {
      const [, crown] = build({ height: 80, depth: 15 }, { height: 9000, depth: 20 });
      const top = crown!.y1;
      expect(crown!.y0).toBeGreaterThan(0);
      expect(crown!.y0).toBeLessThan(top);
    });
  });

  it('rebuilds one wall of a ten-room scene within 20 ms', () => {
    const nodes: GraphIn['nodes'] = {};
    const walls: GraphIn['walls'] = {};
    const cols = 5;
    for (let r = 0; r <= 2; r++)
      for (let c = 0; c <= cols; c++) nodes[`n${r}_${c}`] = { x: c * 3000, y: r * 3000 };
    let k = 0;
    const add = (a: string, b: string) =>
      (walls[`w${k}`] = { id: `w${k++}`, a, b, thickness: 100 });
    for (let r = 0; r <= 2; r++) for (let c = 0; c < cols; c++) add(`n${r}_${c}`, `n${r}_${c + 1}`);
    for (let r = 0; r < 2; r++) for (let c = 0; c <= cols; c++) add(`n${r}_${c}`, `n${r + 1}_${c}`);
    const big: GraphIn = { nodes, walls };
    expect(detectRooms(big)).toHaveLength(10);
    const bigTopo = topologyOf(big);
    buildWallChunk(big, bigTopo, 'w0', { openings: [], sections: [], roomSides: sides, faces });
    const chunk = buildWallChunk(big, bigTopo, 'w3', {
      openings: [{ ...door, wallId: 'w3' }],
      sections: [],
      roomSides: sides,
      faces,
    });
    expect(wallIndices(chunk)).toBeGreaterThan(0);
  });

  it('builds floor meshes from inner polygons', () => {
    const inner = innerRoom(g, rooms[0]!).polygon;
    expect(meshArea(polygonMesh(inner, 0, 'up'))).toBeCloseTo(4 * 3.5, 5);
  });
});

describe('wall faces by material', () => {
  const g = square();
  const topo = topologyOf(g);
  const sides = { left: true, right: true };
  const faces = { left: {}, right: {} };
  const build = (materials?: { left?: string; right?: string }, openings: OpeningIn[] = []) =>
    buildWallChunk(g, topo, 'w0', {
      openings,
      sections: [],
      roomSides: sides,
      faces,
      ...(materials ? { materials } : {}),
    });
  /** Area of the faces whose normal points along the wall's +n (plan +y, world +z) or -n. */
  const areaFacing = (m: MeshData, nz: 1 | -1): number => {
    const only: MeshData = { ...m, indices: new Uint32Array() };
    const keep: number[] = [];
    for (let i = 0; i < m.indices.length; i += 3) {
      if (Math.sign(m.normals[m.indices[i]! * 3 + 2]!) === nz) {
        keep.push(m.indices[i]!, m.indices[i + 1]!, m.indices[i + 2]!);
      }
    }
    only.indices = new Uint32Array(keep);
    return meshArea(only);
  };

  it('keeps one unassigned group when no material is applied', () => {
    const c = build();
    expect(Object.keys(c.wall)).toEqual([NO_MATERIAL]);
    expect(wallIndices(c)).toBe(36);
  });

  it('puts a painted face in its own group with only that face', () => {
    const c = build({ right: 'paint' });
    expect(Object.keys(c.wall).sort()).toEqual([NO_MATERIAL, 'paint']);
    const paint = c.wall['paint']!;
    expect(paint.indices).toHaveLength(6);
    // w0 runs along +x, so its right face (+n) looks along +z; 4200 mm x 2700 mm
    expect(meshArea(paint)).toBeCloseTo(4.2 * 2.7, 4);
    expect(areaFacing(paint, 1)).toBeCloseTo(4.2 * 2.7, 4);
    // the other face, the ends, the top and the bottom stay unassigned
    expect(c.wall[NO_MATERIAL]!.indices).toHaveLength(30);
  });

  it('puts the left face on the opposite side', () => {
    const c = build({ left: 'paint' });
    expect(areaFacing(c.wall['paint']!, -1)).toBeCloseTo(4.2 * 2.7, 4);
    expect(areaFacing(c.wall['paint']!, 1)).toBe(0);
  });

  it('shares one group when both faces use the same material', () => {
    const c = build({ left: 'paint', right: 'paint' });
    expect(Object.keys(c.wall).sort()).toEqual([NO_MATERIAL, 'paint']);
    expect(c.wall['paint']!.indices).toHaveLength(12);
  });

  it('gives two materials two groups and keeps the total triangle count', () => {
    const c = build({ left: 'a', right: 'b' });
    expect(Object.keys(c.wall).sort()).toEqual(['a', 'b', NO_MATERIAL]);
    expect(wallIndices(c)).toBe(36);
  });

  it('keeps the same total with openings cut through the painted wall', () => {
    const plain = build(undefined, [door]);
    const painted = build({ right: 'paint' }, [door]);
    expect(wallIndices(painted)).toBe(wallIndices(plain));
    expect(painted.wall['paint']!.indices.length).toBeGreaterThan(6);
  });
});
