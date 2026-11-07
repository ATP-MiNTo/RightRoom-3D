import { describe, expect, it } from 'vitest';
import { doubleDoorLeaves, slidingPanels } from './openingLayout';

describe('doubleDoorLeaves', () => {
  it('splits evenly by default', () => {
    const [a, b] = doubleDoorLeaves({ width: 1600 });
    expect([a.hinge, a.u0, a.u1]).toEqual(['start', 0, 800]);
    expect([b.hinge, b.u0, b.u1]).toEqual(['end', 800, 1600]);
  });

  it('makes the active leaf the wider one', () => {
    const left = doubleDoorLeaves({ width: 1600, activeLeaf: 'left', leafSplit: 75 });
    expect(left.map((l) => l.u1 - l.u0)).toEqual([1200, 400]);
    const right = doubleDoorLeaves({ width: 1600, activeLeaf: 'right', leafSplit: 75 });
    expect(right.map((l) => l.u1 - l.u0)).toEqual([400, 1200]);
  });

  it('always covers the whole width in whole mm', () => {
    for (let split = 50; split <= 80; split++) {
      const [a, b] = doubleDoorLeaves({ width: 1333, leafSplit: split });
      expect(Number.isInteger(a.u1)).toBe(true);
      expect(a.u1).toBe(b.u0);
      expect(b.u1).toBe(1333);
    }
  });
});

describe('slidingPanels', () => {
  it('defaults to two sliding panels in alternate lanes', () => {
    const p = slidingPanels({ width: 1800 });
    expect(p.map((x) => [x.u0, x.u1, x.lane, x.fixed])).toEqual([
      [0, 900, 0, false],
      [900, 1800, 1, false],
    ]);
    expect(p.map((x) => x.slides)).toEqual([-1, 1]);
  });

  it('makes the other panels slide towards the fixed panel', () => {
    const left = slidingPanels({ width: 1800, panels: 3, fixedPanel: 'left' });
    expect(left.map((x) => x.fixed)).toEqual([true, false, false]);
    expect(left.map((x) => x.slides)).toEqual([0, -1, -1]);
    expect(left.map((x) => x.lane)).toEqual([0, 1, 0]);
    const right = slidingPanels({ width: 2000, panels: 4, fixedPanel: 'right' });
    expect(right.map((x) => x.fixed)).toEqual([false, false, false, true]);
    expect(right.map((x) => x.slides)).toEqual([1, 1, 1, 0]);
  });

  it('splits four free panels into two that slide each way', () => {
    expect(slidingPanels({ width: 2000, panels: 4 }).map((x) => x.slides)).toEqual([-1, -1, 1, 1]);
  });
});
