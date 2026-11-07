import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LAYOUT,
  PANEL_MIN,
  PLAN_MIN,
  SIDE_MIN,
  VIEWPORT_MIN,
  clampSideW,
  clampViewportH,
  loadLayout,
  saveLayout,
} from './layout';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('clampSideW', () => {
  it('keeps the width inside the minimums of both panes', () => {
    expect(clampSideW(100, 1600)).toBe(SIDE_MIN);
    expect(clampSideW(700, 1600)).toBe(700);
    expect(clampSideW(1500, 1600)).toBe(1600 - PLAN_MIN);
  });

  it('prefers the right column minimum when the window is too narrow for both', () => {
    expect(clampSideW(900, 500)).toBe(SIDE_MIN);
  });

  it('rounds to whole pixels', () => {
    expect(clampSideW(400.6, 1600)).toBe(401);
  });
});

describe('clampViewportH', () => {
  it('keeps the height inside the minimums of both panes', () => {
    expect(clampViewportH(50, 800)).toBe(VIEWPORT_MIN);
    expect(clampViewportH(350, 800)).toBe(350);
    expect(clampViewportH(790, 800)).toBe(800 - PANEL_MIN);
  });

  it('prefers the 3D view minimum when the column is too short for both', () => {
    expect(clampViewportH(300, 300)).toBe(VIEWPORT_MIN);
  });
});

describe('loadLayout', () => {
  it('returns the default layout when nothing is stored', () => {
    expect(loadLayout()).toEqual(DEFAULT_LAYOUT);
    expect(DEFAULT_LAYOUT).toEqual({ sideW: null, viewportH: null });
  });

  it('round-trips a saved layout', () => {
    saveLayout({ sideW: 480, viewportH: 350 });
    expect(loadLayout()).toEqual({ sideW: 480, viewportH: 350 });
  });

  it('keeps one pane at its default when only the other was stored', () => {
    saveLayout({ sideW: 480, viewportH: null });
    expect(loadLayout()).toEqual({ sideW: 480, viewportH: null });
  });

  it('falls back to the default for corrupt JSON', () => {
    localStorage.setItem('rp.layout', '{not json');
    expect(loadLayout()).toEqual(DEFAULT_LAYOUT);
  });

  it('falls back to the default for stored values that are not objects', () => {
    for (const raw of ['null', '42', '"wide"', '[1,2]']) {
      localStorage.setItem('rp.layout', raw);
      expect(loadLayout()).toEqual(DEFAULT_LAYOUT);
    }
  });

  it('ignores values that are not positive finite numbers', () => {
    localStorage.setItem('rp.layout', JSON.stringify({ sideW: '480', viewportH: -20 }));
    expect(loadLayout()).toEqual(DEFAULT_LAYOUT);
    localStorage.setItem('rp.layout', '{"sideW":1e999,"viewportH":0}');
    expect(loadLayout()).toEqual(DEFAULT_LAYOUT);
  });

  it('falls back to the default when reading storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(loadLayout()).toEqual(DEFAULT_LAYOUT);
  });
});

describe('saveLayout', () => {
  it('does not throw when writing storage fails', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => saveLayout({ sideW: 400, viewportH: 300 })).not.toThrow();
  });
});
