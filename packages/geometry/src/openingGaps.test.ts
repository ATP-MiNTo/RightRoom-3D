import { describe, expect, it } from 'vitest';
import { offsetFromLeftGap, offsetFromRightGap, openingBounds, openingGaps } from './openingGaps';
import { topologyOf } from './footprints';
import { chain } from './testUtils';
import type { GraphIn } from './types';

const gaps = (g: GraphIn, wall: string, offset: number, width: number) =>
  openingGaps(g, topologyOf(g), wall, offset, width);

describe('openingGaps', () => {
  it('measures to the inner faces of the perpendicular walls at an L corner', () => {
    // 4000 x 3000 room, 100 thick; w0 is the top wall from (0,0) to (4000,0)
    const g = chain([
      [0, 0],
      [4000, 0],
      [4000, 3000],
      [0, 3000],
    ]);
    expect(openingBounds(g, topologyOf(g), 'w0')).toEqual({ start: 50, end: 3950 });
    expect(gaps(g, 'w0', 1000, 900)).toEqual({ leftGap: 950, rightGap: 2050 });
    // an opening flush with the faces has no gap
    expect(gaps(g, 'w0', 50, 3900)).toEqual({ leftGap: 0, rightGap: 0 });
  });

  it('uses the perpendicular wall thickness, per side', () => {
    const g = chain([
      [0, 0],
      [4000, 0],
      [4000, 3000],
      [0, 3000],
    ]);
    g.walls.w3!.thickness = 200; // left wall
    g.walls.w1!.thickness = 300; // right wall
    expect(openingBounds(g, topologyOf(g), 'w0')).toEqual({ start: 100, end: 3850 });
  });

  it('counts a T stem in the middle of a wall as a crossing', () => {
    // top wall split at x = 2000 with a stem going down
    const g: GraphIn = {
      nodes: {
        a: { x: 0, y: 0 },
        m: { x: 2000, y: 0 },
        b: { x: 4000, y: 0 },
        s: { x: 2000, y: 3000 },
      },
      walls: {
        w1: { id: 'w1', a: 'a', b: 'm', thickness: 100 },
        w2: { id: 'w2', a: 'm', b: 'b', thickness: 100 },
        stem: { id: 'stem', a: 'm', b: 's', thickness: 160 },
      },
    };
    const topo = topologyOf(g);
    // w1 runs to the stem: its end face is the stem's left face
    expect(openingBounds(g, topo, 'w1')).toEqual({ start: 0, end: 1920 });
    expect(openingGaps(g, topo, 'w1', 1000, 800)).toEqual({ leftGap: 1000, rightGap: 120 });
    // w2 starts at the stem: u = 0 is the stem node, so its start face is at +80
    expect(openingBounds(g, topo, 'w2')).toEqual({ start: 80, end: 2000 });
  });

  it('passes through a collinear split with no crossing', () => {
    const g: GraphIn = {
      nodes: { a: { x: 0, y: 0 }, m: { x: 1500, y: 0 }, b: { x: 4000, y: 0 } },
      walls: {
        w1: { id: 'w1', a: 'a', b: 'm', thickness: 100 },
        w2: { id: 'w2', a: 'm', b: 'b', thickness: 100 },
      },
    };
    const topo = topologyOf(g);
    expect(openingBounds(g, topo, 'w1')).toEqual({ start: 0, end: 4000 });
    expect(openingBounds(g, topo, 'w2')).toEqual({ start: -1500, end: 2500 });
    expect(openingGaps(g, topo, 'w1', 1000, 900)).toEqual({ leftGap: 1000, rightGap: 2100 });
  });

  it('measures to the wall end at a free end', () => {
    const g = chain(
      [
        [0, 0],
        [4000, 0],
      ],
      100,
      false,
    );
    expect(gaps(g, 'w0', 500, 900)).toEqual({ leftGap: 500, rightGap: 2600 });
  });

  it('stops at the face of the crossing wall in an open L and at the free end', () => {
    // an open L: w0 horizontal then w1 down. w0's end is a corner, so it is crossed by w1.
    const g = chain(
      [
        [0, 0],
        [4000, 0],
        [4000, 3000],
      ],
      100,
      false,
    );
    expect(openingBounds(g, topologyOf(g), 'w0')).toEqual({ start: 0, end: 3950 });
    // the vertical wall's far end is free, and its start is a corner with the horizontal wall
    expect(openingBounds(g, topologyOf(g), 'w1')).toEqual({ start: 50, end: 3000 });
  });

  it('gives the same gaps whichever way the walls were drawn', () => {
    const forward = chain([
      [0, 0],
      [4000, 0],
      [4000, 3000],
      [0, 3000],
    ]);
    const reversed = chain([
      [0, 3000],
      [4000, 3000],
      [4000, 0],
      [0, 0],
    ]);
    // reversed w2 is the top wall drawn from right to left: u runs from x = 4000 to x = 0
    expect(gaps(forward, 'w0', 1000, 900)).toEqual({ leftGap: 950, rightGap: 2050 });
    expect(gaps(reversed, 'w2', 4000 - 1000 - 900, 900)).toEqual({ leftGap: 2050, rightGap: 950 });
    // a collinear chain split and drawn the other way
    const split: GraphIn = {
      nodes: {
        a: { x: 4000, y: 0 },
        m: { x: 1500, y: 0 },
        b: { x: 0, y: 0 },
        s: { x: 1500, y: 2000 },
      },
      walls: {
        w1: { id: 'w1', a: 'a', b: 'm', thickness: 100 },
        w2: { id: 'w2', a: 'm', b: 'b', thickness: 100 },
        st: { id: 'st', a: 's', b: 'm', thickness: 100 },
      },
    };
    expect(openingBounds(split, topologyOf(split), 'w2')).toEqual({ start: 50, end: 1500 });
  });

  it('walks across several collinear walls to a crossing', () => {
    const g: GraphIn = {
      nodes: {
        a: { x: 0, y: 0 },
        m1: { x: 1000, y: 0 },
        m2: { x: 2500, y: 0 },
        b: { x: 4000, y: 0 },
        s: { x: 4000, y: 2000 },
      },
      walls: {
        w1: { id: 'w1', a: 'a', b: 'm1', thickness: 100 },
        w2: { id: 'w2', a: 'm1', b: 'm2', thickness: 100 },
        w3: { id: 'w3', a: 'm2', b: 'b', thickness: 100 },
        down: { id: 'down', a: 'b', b: 's', thickness: 200 },
      },
    };
    const topo = topologyOf(g);
    expect(openingBounds(g, topo, 'w2')).toEqual({ start: -1000, end: 2900 });
  });

  it('is undone by the inverse functions', () => {
    const g = chain([
      [0, 0],
      [4000, 0],
      [4000, 3000],
      [0, 3000],
    ]);
    const topo = topologyOf(g);
    for (const [offset, width] of [
      [50, 900],
      [1234, 1000],
      [3000, 900],
    ] as const) {
      const { leftGap, rightGap } = openingGaps(g, topo, 'w0', offset, width);
      expect(offsetFromLeftGap(g, topo, 'w0', leftGap)).toBe(offset);
      expect(offsetFromRightGap(g, topo, 'w0', rightGap, width)).toBe(offset);
    }
    expect(offsetFromLeftGap(g, topo, 'w0', 300)).toBe(350);
    expect(offsetFromRightGap(g, topo, 'w0', 300, 900)).toBe(2750);
  });
});
