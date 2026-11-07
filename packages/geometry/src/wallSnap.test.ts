import { describe, expect, it } from 'vitest';
import type { Vec2 } from '@rp/schema';
import { roundMm } from '@rp/units';
import { chain } from './testUtils';
import type { GraphIn } from './types';
import {
  buildWallSnapIndex,
  pointAtWallDistance,
  snapWallPoint,
  touchesWalls,
  type WallSnapOptions,
  type WallSnapResult,
} from './wallSnap';

/** Radii in screen pixels, turned into mm for the given zoom. */
const PX = { node: 14, mid: 12, intersection: 10, guide: 6, wall: 12 };
function opts(scale = 1, over: Partial<WallSnapOptions> = {}): WallSnapOptions {
  return {
    radiusMm: {
      node: PX.node / scale,
      mid: PX.mid / scale,
      intersection: PX.intersection / scale,
      guide: PX.guide / scale,
      wall: PX.wall / scale,
    },
    gridStep: 10,
    start: null,
    alt: false,
    guidesOn: true,
    ...over,
  };
}
const radii = (over: Partial<WallSnapOptions['radiusMm']>): WallSnapOptions['radiusMm'] => ({
  ...opts().radiusMm,
  ...over,
});

/** Two walls (the second one thicker) plus two loose nodes that only provide guides. */
const sample: GraphIn = {
  nodes: {
    a: { x: 1000, y: 1000 },
    b: { x: 5000, y: 1000 },
    c: { x: 5000, y: 3000 },
    d: { x: 2000, y: 2500 },
    e: { x: 3000, y: 3500 },
  },
  walls: {
    w0: { id: 'w0', a: 'a', b: 'b', thickness: 100 },
    w1: { id: 'w1', a: 'b', b: 'c', thickness: 200 },
  },
};
const sampleIndex = buildWallSnapIndex(sample);
const snap = (cursor: Vec2, o = opts(), index = sampleIndex) => snapWallPoint(cursor, index, o);

describe('priority', () => {
  it('prefers a node over a midpoint that is closer to the cursor', () => {
    const g: GraphIn = {
      nodes: { p: { x: 0, y: 0 }, q: { x: 100, y: 0 } },
      walls: { w: { id: 'w', a: 'p', b: 'q', thickness: 100 } },
    };
    const r = snap(
      { x: 50, y: 3 },
      opts(1, { radiusMm: radii({ node: 60 }) }),
      buildWallSnapIndex(g),
    );
    expect(r).toMatchObject({ kind: 'node', point: { x: 0, y: 0 }, targetId: 'p' });
  });

  it('prefers a midpoint over the guide intersection it coincides with', () => {
    const r = snap({ x: 3003, y: 1002 });
    expect(r).toMatchObject({ kind: 'midpoint', point: { x: 3000, y: 1000 }, targetId: 'w0' });
  });

  it('prefers a guide intersection over a single guide', () => {
    const r = snap({ x: 2004, y: 2996 });
    expect(r.kind).toBe('guideIntersection');
    expect(r.point).toEqual({ x: 2000, y: 3000 });
    expect(r.guides).toEqual([
      { axis: 'x', value: 2000, from: 2500, to: 3000 },
      { axis: 'z', value: 3000, from: 2000, to: 5000 },
    ]);
  });

  it('prefers a single guide over a point on a wall and keeps the point on that wall', () => {
    const r = snap({ x: 2004, y: 1006 });
    expect(r.kind).toBe('guide');
    expect(r.point).toEqual({ x: 2000, y: 1000 });
    expect(r.guides).toEqual([{ axis: 'x', value: 2000, from: 1000, to: 2500 }]);
  });

  it('prefers a point on a wall over the grid, and the grid over nothing', () => {
    expect(snap({ x: 4003, y: 1008 }).kind).toBe('wall');
    const r = snap({ x: 4003, y: 2008 });
    expect(r).toMatchObject({ kind: 'grid', point: { x: 4000, y: 2010 } });
    expect(snap({ x: 4003.4, y: 2008.6 }, opts(1, { gridStep: 0 }))).toMatchObject({
      kind: 'none',
      point: { x: 4003, y: 2009 },
    });
  });

  it('does not use a wall as its own alignment guide', () => {
    expect(snap({ x: 4003, y: 1000 }).kind).toBe('wall');
    expect(snap({ x: 5004, y: 2600 }).kind).toBe('wall');
  });

  it('skips guides when they are switched off', () => {
    expect(snap({ x: 2004, y: 2996 }, opts(1, { guidesOn: false })).kind).toBe('grid');
  });
});

describe('points on a wall', () => {
  it('projects perpendicularly and rounds along the wall to the grid', () => {
    expect(snap({ x: 4004.6, y: 1007 }).point).toEqual({ x: 4000, y: 1000 });
    expect(snap({ x: 4030, y: 1007 }, opts(1, { gridStep: 50 })).point).toEqual({
      x: 4050,
      y: 1000,
    });
    expect(snap({ x: 4004.6, y: 1007 }, opts(1, { gridStep: 0 })).point).toEqual({
      x: 4005,
      y: 1000,
    });
    expect(snap({ x: 5008, y: 2600 }).point).toEqual({ x: 5000, y: 2600 });
  });

  it('hands the end zones to the wall node', () => {
    const o = opts(1, { gridStep: 0, radiusMm: radii({ node: 4, guide: 1, intersection: 1 }) });
    expect(snap({ x: 1006, y: 1000 }, o)).toMatchObject({ kind: 'node', targetId: 'a' });
    expect(snap({ x: 4995, y: 1000 }, o)).toMatchObject({ kind: 'node', targetId: 'b' });
    expect(snap({ x: 1012, y: 1000 }, o).kind).toBe('wall');
  });

  it('measures from the inner face of a perpendicular wall at the reference corner', () => {
    // Reference corner b meets the 200 mm wall w1: 1000 mm of centre line is 900 mm of inner face.
    const r = snap({ x: 4003, y: 1008 });
    expect(r).toMatchObject({
      kind: 'wall',
      targetId: 'w0',
      referenceNodeId: 'b',
      distanceMm: 900,
      alongWall: true,
    });
  });

  it('measures from the centre line when no wall meets the reference corner', () => {
    const g: GraphIn = {
      nodes: { p: { x: 0, y: 0 }, q: { x: 4000, y: 0 } },
      walls: { w: { id: 'w', a: 'p', b: 'q', thickness: 100 } },
    };
    const r = snap({ x: 1200, y: 2 }, opts(), buildWallSnapIndex(g));
    expect(r).toMatchObject({ kind: 'wall', referenceNodeId: 'p', distanceMm: 1200 });
  });

  it('ignores a wall that continues straight through the reference corner', () => {
    const g: GraphIn = {
      nodes: { p: { x: 0, y: 0 }, m: { x: 2000, y: 0 }, q: { x: 4000, y: 0 } },
      walls: {
        w1: { id: 'w1', a: 'p', b: 'm', thickness: 300 },
        w2: { id: 'w2', a: 'm', b: 'q', thickness: 300 },
      },
    };
    const r = snap({ x: 2500, y: 1 }, opts(), buildWallSnapIndex(g));
    expect(r).toMatchObject({ referenceNodeId: 'm', distanceMm: 500 });
  });
});

describe('capture radius in screen pixels', () => {
  it.each([0.05, 0.5])('snaps 10 px from a node but not 16 px at scale %s', (scale) => {
    const near = snap({ x: 1000, y: 1000 - 10 / scale }, opts(scale));
    expect(near).toMatchObject({ kind: 'node', targetId: 'a' });
    expect(snap({ x: 1000, y: 1000 - 16 / scale }, opts(scale)).kind).not.toBe('node');
  });

  it('reaches a guide only within its radius', () => {
    expect(snap({ x: 2005, y: 1800 }).kind).toBe('guide');
    expect(snap({ x: 2008, y: 1800 }).kind).toBe('grid');
    expect(snap({ x: 1000 + 5 / 0.05, y: 1800 }, opts(0.05)).kind).toBe('guide');
  });
});

describe('Alt', () => {
  it('only rounds to the grid', () => {
    const r = snap({ x: 1004, y: 1006 }, opts(1, { alt: true }));
    expect(r).toEqual({ point: { x: 1000, y: 1010 }, kind: 'grid', guides: [] });
    expect(snap({ x: 1004.4, y: 1006.5 }, opts(1, { alt: true, gridStep: 0 }))).toEqual({
      point: { x: 1004, y: 1007 },
      kind: 'none',
      guides: [],
    });
  });

  it('keeps the drawing axis through the chain start', () => {
    const r = snap({ x: 1500, y: 1033 }, opts(1, { alt: true, start: { x: 1000, y: 1000 } }));
    expect(r.point).toEqual({ x: 1500, y: 1000 });
  });
});

describe('with a chain start', () => {
  const start = { x: 2000, y: 1800 };

  it('stays on the dominant axis through the start', () => {
    expect(snap({ x: 4003, y: 1900 }, opts(1, { start })).point).toEqual({ x: 4000, y: 1800 });
    expect(snap({ x: 2300, y: 3000 }, opts(1, { start })).point).toEqual({ x: 2000, y: 3000 });
  });

  it('snaps only to nodes that line up with the start', () => {
    expect(snap({ x: 1006, y: 1030 }, opts(1, { start: { x: 2000, y: 1000 } }))).toMatchObject({
      kind: 'node',
      targetId: 'a',
    });
    const off = snap(
      { x: 1006, y: 1030 },
      opts(1, { start: { x: 2000, y: 1100 }, radiusMm: radii({ node: 200 }) }),
    );
    expect(off.point.y).toBe(1100);
    expect(off.kind).not.toBe('node');
  });

  it('lands where the drawing axis crosses a wall', () => {
    const r = snap({ x: 4995, y: 1850 }, opts(1, { start }));
    expect(r).toMatchObject({
      kind: 'wall',
      targetId: 'w1',
      point: { x: 5000, y: 1800 },
      alongWall: false,
    });
    expect(r.distanceMm).toBe(750);
  });

  it('slides along a wall that lies on the drawing axis', () => {
    const r = snap({ x: 4003, y: 1010 }, opts(1, { start: { x: 3500, y: 1000 } }));
    expect(r).toMatchObject({
      kind: 'wall',
      targetId: 'w0',
      point: { x: 4000, y: 1000 },
      alongWall: true,
    });
  });

  it('shows a guide along the axis', () => {
    const r = snap({ x: 3004, y: 1800 }, opts(1, { start }));
    expect(r.kind).toBe('guide');
    expect(r.point).toEqual({ x: 3000, y: 1800 });
    expect(r.guides).toEqual([{ axis: 'x', value: 3000, from: 1800, to: 3500 }]);
  });

  it('never snaps back onto the start itself', () => {
    const r = snap({ x: 2004, y: 2508 }, opts(1, { start: { x: 2000, y: 2500 } }));
    expect(r.kind).toBe('grid');
    expect(r.point).toEqual({ x: 2000, y: 2510 });
  });
});

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function randomGraph(rand: () => number): GraphIn {
  const nodes: GraphIn['nodes'] = {};
  const at = (i: number, j: number) => `n${i}_${j}`;
  const node = (i: number, j: number) => (nodes[at(i, j)] ??= { x: i * 500, y: j * 500 });
  const walls: GraphIn['walls'] = {};
  for (let k = 0; k < 50; k++) {
    const i = Math.floor(rand() * 11);
    const j = Math.floor(rand() * 11);
    const len = 1 + Math.floor(rand() * 4);
    const [i2, j2] = rand() < 0.5 ? [Math.min(10, i + len), j] : [i, Math.min(10, j + len)];
    if (i === i2 && j === j2) continue;
    node(i, j);
    node(i2, j2);
    walls[`w${k}`] = {
      id: `w${k}`,
      a: at(i, j),
      b: at(i2, j2),
      thickness: 100 + 2 * Math.floor(rand() * 5),
    };
  }
  for (let k = 0; k < 5; k++) node(Math.floor(rand() * 11), Math.floor(rand() * 11));
  return { nodes, walls };
}

/** The same rules as snapWallPoint (no chain start), evaluated by scanning everything. */
function reference(cursor: Vec2, g: GraphIn, o: WallSnapOptions): WallSnapResult {
  const r = o.radiusMm;
  const round = (v: number) =>
    o.gridStep > 0 ? Math.round(v / o.gridStep) * o.gridStep : roundMm(v);
  const rounded = { x: round(cursor.x), y: round(cursor.y) };
  const dist = (p: Vec2) => Math.hypot(p.x - cursor.x, p.y - cursor.y);
  const pick = <T extends { id: string }>(items: (T & { d: number })[], radius: number) =>
    items.filter((i) => i.d <= radius).sort((p, q) => p.d - q.d || (p.id < q.id ? -1 : 1))[0];
  const mid = (w: GraphIn['walls'][string]) => ({
    x: roundMm((g.nodes[w.a]!.x + g.nodes[w.b]!.x) / 2),
    y: roundMm((g.nodes[w.a]!.y + g.nodes[w.b]!.y) / 2),
  });

  const node = pick(
    Object.entries(g.nodes).map(([id, p]) => ({ id, p, d: dist(p) })),
    r.node,
  );
  if (node) return { point: node.p, kind: 'node', targetId: node.id, guides: [] };
  const m = pick(
    Object.values(g.walls).map((w) => ({ id: w.id, p: mid(w), d: dist(mid(w)) })),
    r.mid,
  );
  if (m) return { point: m.p, kind: 'midpoint', targetId: m.id, guides: [] };

  const hits = Object.values(g.walls).flatMap((w) => {
    const a = g.nodes[w.a]!;
    const b = g.nodes[w.b]!;
    const horizontal = a.y === b.y;
    const along = horizontal ? cursor.x : cursor.y;
    const lo = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
    const hi = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
    const d = Math.abs(horizontal ? cursor.y - a.y : cursor.x - a.x);
    return along >= lo && along <= hi ? [{ id: w.id, w, horizontal, a, b, d }] : [];
  });
  const hit = pick(hits, r.wall);

  const xs = new Set(Object.values(g.nodes).map((p) => p.x));
  const ys = new Set(Object.values(g.nodes).map((p) => p.y));
  const nearest = (values: Set<number>, target: number, skip: number | null) =>
    [...values]
      .filter((v) => v !== skip)
      .map((v) => ({ v, d: Math.abs(v - target) }))
      .sort((p, q) => p.d - q.d)[0];
  const gx = nearest(xs, cursor.x, hit && !hit.horizontal ? hit.a.x : null);
  const gy = nearest(ys, cursor.y, hit?.horizontal ? hit.a.y : null);
  const reach = Math.max(r.intersection, r.guide);
  const gxIn = gx && gx.d <= reach ? gx : undefined;
  const gyIn = gy && gy.d <= reach ? gy : undefined;
  if (o.guidesOn) {
    if (gxIn && gyIn && gxIn.d <= r.intersection && gyIn.d <= r.intersection)
      return { point: { x: gxIn.v, y: gyIn.v }, kind: 'guideIntersection', guides: [] };
    const singles = [
      gxIn && gxIn.d <= r.guide ? { axis: 'x', ...gxIn } : null,
      gyIn && gyIn.d <= r.guide ? { axis: 'y', ...gyIn } : null,
    ]
      .filter((s) => s !== null)
      .sort((p, q) => p.d - q.d);
    const single = singles[0];
    if (single) {
      const point =
        single.axis === 'x'
          ? { x: single.v, y: hit?.horizontal ? hit.a.y : rounded.y }
          : { x: hit && !hit.horizontal ? hit.a.x : rounded.x, y: single.v };
      return { point, kind: 'guide', guides: [] };
    }
  }

  if (hit) {
    const coord = (p: Vec2) => (hit.horizontal ? p.x : p.y);
    const along = round(hit.horizontal ? cursor.x : cursor.y);
    const ends = [hit.w.a, hit.w.b].map((id) => ({ id, d: Math.abs(coord(g.nodes[id]!) - along) }));
    ends.sort((p, q) => p.d - q.d);
    const [near, far] = ends as [(typeof ends)[number], (typeof ends)[number]];
    if (near.d < 10 || far.d < 10) {
      const e = near.d < 10 ? near : far;
      return { point: g.nodes[e.id]!, kind: 'node', targetId: e.id, guides: [] };
    }
    const half = Math.max(
      0,
      ...Object.values(g.walls)
        .filter((o2) => o2.id !== hit.id && (o2.a === near.id || o2.b === near.id))
        .filter((o2) => (g.nodes[o2.a]!.y === g.nodes[o2.b]!.y) !== hit.horizontal)
        .map((o2) => o2.thickness / 2),
    );
    return {
      point: hit.horizontal ? { x: along, y: hit.a.y } : { x: hit.a.x, y: along },
      kind: 'wall',
      targetId: hit.id,
      referenceNodeId: near.id,
      distanceMm: Math.max(0, near.d - half),
      alongWall: true,
      guides: [],
    };
  }
  return { point: rounded, kind: o.gridStep > 0 ? 'grid' : 'none', guides: [] };
}

describe('index against a full scan', () => {
  it('returns what scanning every node and wall returns', () => {
    const rand = seeded(7);
    const g = randomGraph(rand);
    const index = buildWallSnapIndex(g);
    const kinds = new Set<string>();
    for (let i = 0; i < 1500; i++) {
      const cursor = { x: rand() * 5400 - 200, y: rand() * 5400 - 200 };
      const scale = [0.05, 0.2, 0.8][i % 3]!;
      const o = opts(scale, { gridStep: [0, 10, 50][i % 3]!, guidesOn: i % 5 !== 0 });
      const got = snapWallPoint(cursor, index, o);
      const want = reference(cursor, g, o);
      kinds.add(got.kind);
      expect({
        kind: got.kind,
        point: got.point,
        targetId: got.targetId,
        d: got.distanceMm,
      }).toEqual({
        kind: want.kind,
        point: want.point,
        targetId: want.targetId,
        d: want.distanceMm,
      });
    }
    expect([...kinds].sort()).toEqual(
      ['grid', 'guide', 'guideIntersection', 'midpoint', 'node', 'none', 'wall'].sort(),
    );
  });
});

describe('rebuilding the index', () => {
  it('sees a node added by splitting a wall, while the old index is unchanged', () => {
    const before = chain(
      [
        [0, 0],
        [4000, 0],
      ],
      100,
      false,
    );
    const after: GraphIn = {
      nodes: { ...before.nodes, m: { x: 2000, y: 0 } },
      walls: {
        w0: { id: 'w0', a: 'n0', b: 'm', thickness: 100 },
        tail: { id: 'tail', a: 'm', b: 'n1', thickness: 100 },
      },
    };
    const cursor = { x: 2004, y: 3 };
    expect(snapWallPoint(cursor, buildWallSnapIndex(before), opts()).kind).toBe('midpoint');
    const oldIndex = buildWallSnapIndex(before);
    const index = buildWallSnapIndex(after);
    expect(snapWallPoint(cursor, index, opts())).toMatchObject({ kind: 'node', targetId: 'm' });
    expect(snapWallPoint(cursor, oldIndex, opts()).kind).toBe('midpoint');
  });
});

describe('typed distance along a wall', () => {
  const room = buildWallSnapIndex(
    chain(
      [
        [1000, 1000],
        [5100, 1000],
        [5100, 4600],
        [1000, 4600],
      ],
      100,
    ),
  );

  it('places the point from the inner face of the reference corner', () => {
    expect(pointAtWallDistance(room, 'w0', 'n0', 1200)).toEqual({ x: 2250, y: 1000 });
    expect(pointAtWallDistance(room, 'w0', 'n1', 1200)).toEqual({ x: 3850, y: 1000 });
    expect(pointAtWallDistance(room, 'w1', 'n1', 500)).toEqual({ x: 5100, y: 1550 });
    expect(pointAtWallDistance(room, 'w2', 'n2', 500)).toEqual({ x: 4550, y: 4600 });
  });

  it('refuses distances in the end zones or past the wall', () => {
    expect(pointAtWallDistance(room, 'w0', 'n0', 0)).toBeNull();
    expect(pointAtWallDistance(room, 'w0', 'n0', 4100)).toBeNull();
    expect(pointAtWallDistance(room, 'w0', 'n0', -100)).toBeNull();
  });

  it('refuses an unknown wall or a node that is not an end of it', () => {
    expect(pointAtWallDistance(room, 'nope', 'n0', 100)).toBeNull();
    expect(pointAtWallDistance(room, 'w0', 'n2', 100)).toBeNull();
  });
});

describe('touchesWalls', () => {
  const index = buildWallSnapIndex(sample);
  it('is true on nodes and anywhere on a centre line, false elsewhere', () => {
    expect(touchesWalls(index, { x: 2000, y: 2500 })).toBe(true);
    expect(touchesWalls(index, { x: 1000, y: 1000 })).toBe(true);
    expect(touchesWalls(index, { x: 3000, y: 1000 })).toBe(true);
    expect(touchesWalls(index, { x: 5000, y: 2222 })).toBe(true);
    expect(touchesWalls(index, { x: 3000, y: 1001 })).toBe(false);
    expect(touchesWalls(index, { x: 6000, y: 1000 })).toBe(false);
  });
});
