import { describe, expect, it } from 'vitest';
import { footprintOBB } from './collision';
import { tiltedExtent } from './tiltedExtent';

const box = { w: 800, d: 600, h: 720 };

describe('tiltedExtent', () => {
  it('returns the size unchanged without tilt or pivot', () => {
    expect(tiltedExtent(box, 0, 0)).toEqual({ w: 800, d: 600, lo: 0, hi: 720 });
  });

  it('lays the height along x for a quarter pivot', () => {
    // pivot of 90 degrees lays the height along x: the box is as wide as it is tall
    const e = tiltedExtent(box, 0, 90);
    expect(e.w).toBeCloseTo(2 * 720, 3);
    expect(e.d).toBe(600);
    expect(e.hi).toBeCloseTo(400, 3);
    expect(e.lo).toBeCloseTo(-400, 3);
  });

  it('leans front to back with tilt, growing the depth', () => {
    const e = tiltedExtent(box, 90, 0);
    expect(e.w).toBe(800);
    expect(e.d).toBeCloseTo(2 * 720, 3);
    expect(e.lo).toBeCloseTo(-300, 3);
    expect(e.hi).toBeCloseTo(300, 3);
  });

  it('grows the footprint and lowers the lowest point for a 30 degree lean', () => {
    const e = tiltedExtent(box, 30, 20);
    expect(e.w).toBeGreaterThan(box.w);
    expect(e.d).toBeGreaterThan(box.d);
    expect(e.lo).toBeLessThan(0);
    expect(e.hi).toBeGreaterThan(box.h * Math.cos(Math.PI / 6) * Math.cos(Math.PI / 9) - 1);
  });

  it('is the same for opposite pivot signs, so a mirror cannot shrink it', () => {
    const a = tiltedExtent(box, 10, 25);
    const b = tiltedExtent(box, 10, -25);
    expect(a.w).toBeCloseTo(b.w, 6);
    expect(a.lo).toBeCloseTo(b.lo, 6);
  });

  it('makes a larger plan box than the untilted one', () => {
    const e = tiltedExtent(box, 25, 0);
    const tilted = footprintOBB({ x: 0, z: 0 }, e, 30);
    const flat = footprintOBB({ x: 0, z: 0 }, box, 30);
    expect(tilted.hy).toBeGreaterThan(flat.hy);
    expect(tilted.hx).toBe(flat.hx);
  });
});
