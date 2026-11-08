import { describe, expect, it } from 'vitest';
import { dragOpeningOffset, wallAxisU } from './openingDrag';

describe('dragOpeningOffset', () => {
  it('moves by the pointer delta', () => {
    expect(dragOpeningOffset(500, 300, 900, 4000, 0)).toBe(800);
    expect(dragOpeningOffset(500, -200, 900, 4000, 0)).toBe(300);
  });
  it('clamps to both ends of the wall', () => {
    expect(dragOpeningOffset(500, -9000, 900, 4000, 0)).toBe(0);
    expect(dragOpeningOffset(500, 9000, 900, 4000, 0)).toBe(3100);
  });
  it('snaps to the grid, then clamps', () => {
    expect(dragOpeningOffset(500, 37, 900, 4000, 100)).toBe(500);
    expect(dragOpeningOffset(500, 60, 900, 4000, 100)).toBe(600);
    expect(dragOpeningOffset(500, 2590, 900, 4000, 100)).toBe(3100);
  });
  it('rounds to whole mm when the grid is off', () => {
    expect(dragOpeningOffset(500, 10.6, 900, 4000, 0)).toBe(511);
  });
  it('pins an opening as wide as the wall to 0', () => {
    expect(dragOpeningOffset(0, 50, 4000, 4000, 0)).toBe(0);
  });
});

describe('wallAxisU', () => {
  it('measures from the start node towards the end node', () => {
    expect(wallAxisU({ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 300, y: 80 })).toBe(300);
    expect(wallAxisU({ x: 1000, y: 0 }, { x: 0, y: 0 }, { x: 300, y: 80 })).toBe(700);
    expect(wallAxisU({ x: 0, y: 0 }, { x: 0, y: 1000 }, { x: 80, y: 300 })).toBe(300);
    expect(wallAxisU({ x: 0, y: 1000 }, { x: 0, y: 0 }, { x: 80, y: 300 })).toBe(700);
  });
});
