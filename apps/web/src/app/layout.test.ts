import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LAYOUT,
  EDGE_GAP,
  MINI_H,
  MINI_W,
  SLOTS,
  clampRect,
  clampSplitW,
  cornerRect,
  defaultPropsRect,
  dockProps,
  effectiveMiniCorner,
  enterMode,
  leaveFullScreen,
  miniSize,
  moduleRole,
  nearestFreeCorner,
  popOutProps,
  resizeRect,
  snapMiniCorner,
  swapSlots,
  toggleFullScreen,
  type Layout,
  type Rect,
  type Slots,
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
    expect(DEFAULT_LAYOUT).toMatchObject({
      sideW: null,
      viewportH: null,
      mode: 'default',
      slots: { left: 'plan', topRight: 'view3d', bottomRight: 'props' },
    });
  });

  it('round-trips a saved layout', () => {
    saveLayout({ ...DEFAULT_LAYOUT, sideW: 480, viewportH: 350 });
    expect(loadLayout()).toEqual({ ...DEFAULT_LAYOUT, sideW: 480, viewportH: 350 });
  });

  it('keeps one pane at its default when only the other was stored', () => {
    saveLayout({ ...DEFAULT_LAYOUT, sideW: 480 });
    expect(loadLayout()).toEqual({ ...DEFAULT_LAYOUT, sideW: 480 });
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
    expect(() => saveLayout({ ...DEFAULT_LAYOUT, sideW: 400, viewportH: 300 })).not.toThrow();
  });
});

const AREA = { w: 1200, h: 900 };
const MINI = { w: MINI_W, h: MINI_H };
const isPermutation = (s: Slots) => new Set(SLOTS.map((k) => s[k])).size === 3;
const inside = (r: Rect, a = AREA) => r.x >= 0 && r.y >= 0 && r.x + r.w <= a.w && r.y + r.h <= a.h;

describe('swapSlots', () => {
  it('exchanges the module with the one in the target slot', () => {
    expect(swapSlots(DEFAULT_LAYOUT.slots, 'plan', 'topRight')).toEqual({
      left: 'view3d',
      topRight: 'plan',
      bottomRight: 'props',
    });
  });

  it('does nothing when the module is already there', () => {
    expect(swapSlots(DEFAULT_LAYOUT.slots, 'plan', 'left')).toBe(DEFAULT_LAYOUT.slots);
  });

  it('always keeps a permutation, and swapping twice restores the arrangement', () => {
    let slots = DEFAULT_LAYOUT.slots;
    for (const [id, slot] of [
      ['props', 'left'],
      ['view3d', 'bottomRight'],
      ['plan', 'topRight'],
      ['plan', 'left'],
    ] as const) {
      slots = swapSlots(slots, id, slot);
      expect(isPermutation(slots)).toBe(true);
    }
    const there = swapSlots(DEFAULT_LAYOUT.slots, 'props', 'left');
    expect(swapSlots(there, 'props', 'bottomRight')).toEqual(DEFAULT_LAYOUT.slots);
  });
});

describe('modes', () => {
  it('Full screen starts on the 3D view and remembers where it came from', () => {
    const l = enterMode(DEFAULT_LAYOUT, 'fullscreen');
    expect(l).toMatchObject({ mode: 'fullscreen', primary: 'view3d', prevMode: 'default' });
    expect(leaveFullScreen(l).mode).toBe('default');
  });

  it('choosing the current mode changes nothing', () => {
    expect(enterMode(DEFAULT_LAYOUT, 'default')).toBe(DEFAULT_LAYOUT);
    expect(leaveFullScreen(DEFAULT_LAYOUT)).toBe(DEFAULT_LAYOUT);
  });

  it('Split and Overlay start with the plan as the left or big view', () => {
    const full = enterMode(DEFAULT_LAYOUT, 'fullscreen');
    expect(enterMode(full, 'split')).toMatchObject({ mode: 'split', primary: 'plan' });
    expect(enterMode(full, 'overlay')).toMatchObject({ mode: 'overlay', primary: 'plan' });
  });

  it('toggleFullScreen enters, switches views and restores the previous mode', () => {
    const split = enterMode(DEFAULT_LAYOUT, 'split');
    const full = toggleFullScreen(split, 'plan');
    expect(full).toMatchObject({ mode: 'fullscreen', primary: 'plan', prevMode: 'split' });
    const other = toggleFullScreen(full, 'view3d');
    expect(other).toMatchObject({ mode: 'fullscreen', primary: 'view3d', prevMode: 'split' });
    expect(toggleFullScreen(other, 'view3d').mode).toBe('split');
  });

  it('a stored prevMode of fullscreen leaves to Default', () => {
    const l: Layout = { ...DEFAULT_LAYOUT, mode: 'fullscreen', prevMode: 'fullscreen' };
    expect(leaveFullScreen(l).mode).toBe('default');
  });

  it('pop-out goes to Split and dock goes to Default', () => {
    const popped = popOutProps(DEFAULT_LAYOUT);
    expect(popped.mode).toBe('split');
    expect(dockProps(popped).mode).toBe('default');
    expect(dockProps(popped).slots).toEqual(DEFAULT_LAYOUT.slots);
  });

  it('gives each module a role for the mode', () => {
    const role = (mode: Layout['mode'], primary: Layout['primary']) =>
      (['plan', 'view3d', 'props'] as const).map((id) => moduleRole({ mode, primary }, id));
    expect(role('default', 'plan')).toEqual(['docked', 'docked', 'docked']);
    expect(role('fullscreen', 'view3d')).toEqual(['hidden', 'main', 'floating']);
    expect(role('split', 'plan')).toEqual(['main', 'main', 'floating']);
    expect(role('overlay', 'view3d')).toEqual(['mini', 'main', 'floating']);
  });
});

describe('clampSplitW', () => {
  it('keeps both views at their minimum', () => {
    expect(clampSplitW(10, 1200)).toBe(320);
    expect(clampSplitW(1190, 1200)).toBe(1200 - 320);
  });
});

describe('floating rectangles', () => {
  it('puts Properties at the top right by default', () => {
    expect(defaultPropsRect(AREA)).toEqual({ x: 1200 - 12 - 340, y: 12, w: 340, h: 560 });
  });

  it('shrinks the default height to fit a short area', () => {
    expect(defaultPropsRect({ w: 1200, h: 400 })).toEqual({ x: 848, y: 12, w: 340, h: 376 });
  });

  it('keeps the title bar reachable after the window shrinks', () => {
    const r = clampRect({ x: 900, y: 600, w: 340, h: 500 }, { w: 800, h: 500 });
    expect(r).toEqual({ x: 460, y: 0, w: 340, h: 500 });
    expect(inside(r, { w: 800, h: 500 })).toBe(true);
  });

  it('applies the minimum size, but never exceeds the area', () => {
    expect(clampRect({ x: 0, y: 0, w: 50, h: 50 }, AREA)).toMatchObject({ w: 260, h: 200 });
    expect(clampRect({ x: 0, y: 0, w: 900, h: 900 }, { w: 200, h: 150 })).toEqual({
      x: 0,
      y: 0,
      w: 200,
      h: 150,
    });
  });

  it('resizes from the corner without leaving the area', () => {
    const start = { x: 100, y: 100, w: 340, h: 300 };
    expect(resizeRect(start, 50, -40, AREA)).toEqual({ x: 100, y: 100, w: 390, h: 260 });
    expect(resizeRect(start, -999, -999, AREA)).toMatchObject({ w: 260, h: 200 });
    expect(resizeRect(start, 9999, 9999, AREA)).toEqual({ x: 100, y: 100, w: 1100, h: 800 });
  });
});

describe('mini window corners', () => {
  const props = defaultPropsRect(AREA); // top right
  const centreOf = (c: Parameters<typeof cornerRect>[0]) => {
    const r = cornerRect(c, MINI, AREA);
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  };

  it('keeps a 12 px gap from the edges', () => {
    expect(cornerRect('tl', MINI, AREA)).toEqual({ x: 12, y: 12, w: 320, h: 220 });
    expect(cornerRect('br', MINI, AREA)).toEqual({
      x: 1200 - EDGE_GAP - 320,
      y: 900 - EDGE_GAP - 220,
      w: 320,
      h: 220,
    });
  });

  it('snaps to the nearest corner when none is blocked', () => {
    expect(snapMiniCorner({ x: 300, y: 200 }, MINI, AREA, null)).toBe('tl');
    expect(snapMiniCorner({ x: 1000, y: 200 }, MINI, AREA, null)).toBe('tr');
    expect(snapMiniCorner({ x: 200, y: 600 }, MINI, AREA, null)).toBe('bl');
    expect(snapMiniCorner({ x: 1000, y: 600 }, MINI, AREA, null)).toBe('br');
  });

  it('avoids the corner Properties covers', () => {
    expect(snapMiniCorner(centreOf('tr'), MINI, AREA, props)).not.toBe('tr');
    // released nearest the top right: the next nearest free corner is the bottom right
    expect(snapMiniCorner({ x: 1000, y: 200 }, MINI, AREA, props)).toBe('br');
  });

  it('takes the nearest corner anyway when every corner is blocked', () => {
    const all = { x: 0, y: 0, w: 1200, h: 900 };
    expect(snapMiniCorner({ x: 1000, y: 200 }, MINI, AREA, all)).toBe('tr');
    expect(snapMiniCorner({ x: 100, y: 600 }, MINI, AREA, all)).toBe('bl');
  });

  it('nearestFreeCorner keeps a free corner and moves off a blocked one', () => {
    expect(nearestFreeCorner('br', MINI, AREA, props)).toBe('br');
    expect(nearestFreeCorner('tr', MINI, AREA, props)).toBe('br');
    const left = { x: 0, y: 0, w: 600, h: 900 };
    expect(nearestFreeCorner('tl', MINI, AREA, left)).toBe('tr');
  });

  it('nearestFreeCorner stays put when all corners are blocked', () => {
    expect(nearestFreeCorner('bl', MINI, AREA, { x: 0, y: 0, w: 1200, h: 900 })).toBe('bl');
  });

  it('effectiveMiniCorner shows the stored corner when it is free', () => {
    expect(effectiveMiniCorner('br', AREA, props)).toBe('br');
    expect(effectiveMiniCorner('tl', AREA, null)).toBe('tl');
  });

  it('effectiveMiniCorner picks the nearest free corner when the stored one is blocked', () => {
    expect(effectiveMiniCorner('tr', AREA, props)).toBe('br');
  });

  it('effectiveMiniCorner goes back to the stored corner once Properties moves away', () => {
    const away = { x: 0, y: 0, w: 600, h: 900 };
    expect(effectiveMiniCorner('tr', AREA, props)).toBe('br');
    expect(effectiveMiniCorner('tr', AREA, away)).toBe('tr');
  });

  it('shrinks the mini window to fit a tiny area', () => {
    expect(miniSize({ w: 200, h: 100 })).toEqual({ w: 176, h: 76 });
    expect(miniSize(AREA)).toEqual(MINI);
  });
});

describe('loadLayout with the new fields', () => {
  it('loads the old {sideW, viewportH} shape and defaults the rest', () => {
    localStorage.setItem('rp.layout', '{"sideW":480,"viewportH":350}');
    expect(loadLayout()).toEqual({ ...DEFAULT_LAYOUT, sideW: 480, viewportH: 350 });
  });

  it('round-trips every field', () => {
    const l: Layout = {
      sideW: 500,
      viewportH: 300,
      splitW: 600,
      mode: 'overlay',
      slots: { left: 'props', topRight: 'plan', bottomRight: 'view3d' },
      primary: 'view3d',
      prevMode: 'split',
      propsRect: { x: 10, y: 20, w: 300, h: 400 },
      miniCorner: 'tl',
    };
    saveLayout(l);
    expect(loadLayout()).toEqual(l);
  });

  it('resets slots that are not a permutation to the default arrangement', () => {
    for (const slots of [
      { left: 'plan', topRight: 'plan', bottomRight: 'props' },
      { left: 'plan', topRight: 'view3d' },
      { left: 'plan', topRight: 'view3d', bottomRight: 'sofa' },
      [],
      'plan',
    ]) {
      localStorage.setItem('rp.layout', JSON.stringify({ sideW: 400, slots, mode: 'split' }));
      expect(loadLayout()).toEqual({ ...DEFAULT_LAYOUT, sideW: 400, mode: 'split' });
    }
  });

  it('falls back field by field', () => {
    localStorage.setItem(
      'rp.layout',
      JSON.stringify({
        sideW: 'wide',
        splitW: 650.4,
        mode: 'cinema',
        primary: 'view3d',
        prevMode: 7,
        miniCorner: 'middle',
        propsRect: { x: 5, y: 6, w: 0, h: 100 },
      }),
    );
    expect(loadLayout()).toEqual({ ...DEFAULT_LAYOUT, splitW: 650, primary: 'view3d' });
  });

  it('accepts a stored props rectangle at the origin', () => {
    localStorage.setItem(
      'rp.layout',
      JSON.stringify({ propsRect: { x: 0, y: 0, w: 300, h: 250 } }),
    );
    expect(loadLayout().propsRect).toEqual({ x: 0, y: 0, w: 300, h: 250 });
  });

  it('falls back to the default when writing and reading storage both throw', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(loadLayout()).toEqual(DEFAULT_LAYOUT);
    expect(() => saveLayout(DEFAULT_LAYOUT)).not.toThrow();
  });
});
