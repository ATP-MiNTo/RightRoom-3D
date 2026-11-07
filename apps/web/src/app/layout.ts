import { readLocal, writeLocal } from '../persistence/localPrefs';

export const PLAN_MIN = 320;
export const SIDE_MIN = 320;
export const VIEWPORT_MIN = 200;
export const PANEL_MIN = 200;
export const DIVIDER_SIZE = 6;
/** Gap between a floating window and the edge of the work area. */
export const EDGE_GAP = 12;
export const PROPS_MIN_W = 260;
export const PROPS_MIN_H = 200;
export const PROPS_DEFAULT_W = 340;
export const PROPS_DEFAULT_H = 560;
export const MINI_W = 320;
export const MINI_H = 220;

const LAYOUT_KEY = 'rp.layout';

export type ModuleId = 'plan' | 'view3d' | 'props';
export type ViewId = 'plan' | 'view3d';
export type SlotId = 'left' | 'topRight' | 'bottomRight';
export type LayoutMode = 'default' | 'fullscreen' | 'split' | 'overlay';
export type MiniCorner = 'tl' | 'tr' | 'bl' | 'br';
export type Slots = Record<SlotId, ModuleId>;

export const MODULES: readonly ModuleId[] = ['plan', 'view3d', 'props'];
export const SLOTS: readonly SlotId[] = ['left', 'topRight', 'bottomRight'];
export const MODES: readonly LayoutMode[] = ['default', 'fullscreen', 'split', 'overlay'];
export const CORNERS: readonly MiniCorner[] = ['tl', 'tr', 'bl', 'br'];

export const MODULE_NAMES: Record<ModuleId, string> = {
  plan: 'Floor plan',
  view3d: '3D view',
  props: 'Properties',
};
export const SLOT_NAMES: Record<SlotId, string> = {
  left: 'Left',
  topRight: 'Top right',
  bottomRight: 'Bottom right',
};
export const MODE_NAMES: Record<LayoutMode, string> = {
  default: 'Default',
  fullscreen: 'Full screen',
  split: 'Split',
  overlay: 'Overlay',
};

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Area {
  w: number;
  h: number;
}

/**
 * Everything the layout remembers per device. Sizes are px; null means the default.
 * `primary` is the big view in Full screen and Overlay and the left view in Split.
 */
export interface Layout {
  sideW: number | null;
  viewportH: number | null;
  splitW: number | null;
  mode: LayoutMode;
  slots: Slots;
  primary: ViewId;
  prevMode: LayoutMode;
  /** Floating Properties rectangle in work-area px. null means the default position. */
  propsRect: Rect | null;
  miniCorner: MiniCorner;
}

export const DEFAULT_SLOTS: Slots = { left: 'plan', topRight: 'view3d', bottomRight: 'props' };

export const DEFAULT_LAYOUT: Layout = {
  sideW: null,
  viewportH: null,
  splitW: null,
  mode: 'default',
  slots: DEFAULT_SLOTS,
  primary: 'plan',
  prevMode: 'default',
  propsRect: null,
  miniCorner: 'br',
};

const clamp = (v: number, lo: number, hi: number): number =>
  Math.round(Math.min(Math.max(v, lo), hi));

/** Width of the right column; the plan keeps at least PLAN_MIN of the `total` width. */
export function clampSideW(w: number, total: number): number {
  return clamp(w, SIDE_MIN, Math.max(SIDE_MIN, total - PLAN_MIN));
}

/** Height of the 3D view; the properties panel keeps at least PANEL_MIN of the `total` height. */
export function clampViewportH(h: number, total: number): number {
  return clamp(h, VIEWPORT_MIN, Math.max(VIEWPORT_MIN, total - PANEL_MIN));
}

/** Width of the left view in Split; the right view keeps at least SIDE_MIN of the `total` width. */
export function clampSplitW(w: number, total: number): number {
  return clamp(w, PLAN_MIN, Math.max(PLAN_MIN, total - SIDE_MIN));
}

// ---- modes and slots (pure) ----

export const otherView = (v: ViewId): ViewId => (v === 'plan' ? 'view3d' : 'plan');

export function slotOf(slots: Slots, id: ModuleId): SlotId {
  return SLOTS.find((s) => slots[s] === id) ?? 'left';
}

/** Puts `id` into `target` and the module that was there into `id`'s old slot. Always a permutation. */
export function swapSlots(slots: Slots, id: ModuleId, target: SlotId): Slots {
  const from = slotOf(slots, id);
  if (from === target) return slots;
  return { ...slots, [from]: slots[target], [target]: id };
}

/**
 * Changes mode. Full screen starts on the 3D view and remembers the mode it came from; Split and
 * Overlay start with the plan as the left or big view. Choosing the current mode changes nothing.
 */
export function enterMode(layout: Layout, mode: LayoutMode): Layout {
  if (layout.mode === mode) return layout;
  if (mode === 'fullscreen') return { ...layout, mode, primary: 'view3d', prevMode: layout.mode };
  if (mode === 'default') return { ...layout, mode };
  return { ...layout, mode, primary: 'plan' };
}

/** Leaves Full screen for the mode it was entered from. Anywhere else it does nothing. */
export function leaveFullScreen(layout: Layout): Layout {
  if (layout.mode !== 'fullscreen') return layout;
  return { ...layout, mode: layout.prevMode === 'fullscreen' ? 'default' : layout.prevMode };
}

/**
 * Maximise a view: enters Full screen on it, switches the full-screen view to it, or (when it is
 * already the full-screen view) returns to the previous mode.
 */
export function toggleFullScreen(layout: Layout, view: ViewId): Layout {
  if (layout.mode !== 'fullscreen') {
    return { ...layout, mode: 'fullscreen', primary: view, prevMode: layout.mode };
  }
  if (layout.primary === view) return leaveFullScreen(layout);
  return { ...layout, primary: view };
}

/** Pop Properties out of the Default layout: Split with floating Properties. */
export const popOutProps = (layout: Layout): Layout => enterMode(layout, 'split');
/** Dock floating Properties back into the Default layout. */
export const dockProps = (layout: Layout): Layout => enterMode(layout, 'default');

export type ModuleRole = 'docked' | 'main' | 'mini' | 'hidden' | 'floating';

export function moduleRole(layout: Pick<Layout, 'mode' | 'primary'>, id: ModuleId): ModuleRole {
  if (layout.mode === 'default') return 'docked';
  if (id === 'props') return 'floating';
  if (layout.mode === 'split') return 'main';
  return layout.primary === id ? 'main' : layout.mode === 'fullscreen' ? 'hidden' : 'mini';
}

// ---- floating windows (pure) ----

const rnd = Math.round;

/** Keeps a floating rectangle fully inside the area with at least the minimum size. */
export function clampRect(rect: Rect, area: Area): Rect {
  const aw = Math.max(0, rnd(area.w));
  const ah = Math.max(0, rnd(area.h));
  const w = clamp(rect.w, Math.min(PROPS_MIN_W, aw), aw);
  const h = clamp(rect.h, Math.min(PROPS_MIN_H, ah), ah);
  return { x: clamp(rect.x, 0, aw - w), y: clamp(rect.y, 0, ah - h), w, h };
}

/** Resizes from the bottom right corner: the top left stays put and the rectangle stays in the area. */
export function resizeRect(rect: Rect, dx: number, dy: number, area: Area): Rect {
  const maxW = Math.max(0, rnd(area.w - rect.x));
  const maxH = Math.max(0, rnd(area.h - rect.y));
  return {
    x: rect.x,
    y: rect.y,
    w: clamp(rect.w + dx, Math.min(PROPS_MIN_W, maxW), maxW),
    h: clamp(rect.h + dy, Math.min(PROPS_MIN_H, maxH), maxH),
  };
}

/** Top right, 12 px from the edges, 340 wide and at most 560 tall. */
export function defaultPropsRect(area: Area): Rect {
  const w = Math.min(PROPS_DEFAULT_W, area.w - 2 * EDGE_GAP);
  const h = Math.min(PROPS_DEFAULT_H, area.h - 2 * EDGE_GAP);
  return clampRect({ x: area.w - EDGE_GAP - w, y: EDGE_GAP, w, h }, area);
}

/** The rectangle Properties actually uses: the stored one, or the default, clamped to the area. */
export function effectivePropsRect(stored: Rect | null, area: Area): Rect {
  return clampRect(stored ?? defaultPropsRect(area), area);
}

export function miniSize(area: Area, gap = EDGE_GAP): Area {
  return {
    w: Math.max(0, Math.min(MINI_W, area.w - 2 * gap)),
    h: Math.max(0, Math.min(MINI_H, area.h - 2 * gap)),
  };
}

export function cornerRect(corner: MiniCorner, mini: Area, area: Area, gap = EDGE_GAP): Rect {
  const left = corner === 'tl' || corner === 'bl';
  const top = corner === 'tl' || corner === 'tr';
  return {
    x: rnd(left ? gap : area.w - gap - mini.w),
    y: rnd(top ? gap : area.h - gap - mini.h),
    w: rnd(mini.w),
    h: rnd(mini.h),
  };
}

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const centre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

function nearestCorner(
  point: { x: number; y: number },
  mini: Area,
  area: Area,
  props: Rect | null,
  gap: number,
): MiniCorner {
  let best: MiniCorner = 'br';
  let bestKey = [Infinity, Infinity];
  for (const corner of CORNERS) {
    const r = cornerRect(corner, mini, area, gap);
    const c = centre(r);
    // free corners always beat blocked ones; distance decides within each group
    const key = [props && overlaps(r, props) ? 1 : 0, Math.hypot(c.x - point.x, c.y - point.y)];
    if (key[0]! < bestKey[0]! || (key[0] === bestKey[0] && key[1]! < bestKey[1]!)) {
      best = corner;
      bestKey = key;
    }
  }
  return best;
}

/**
 * Where a dragged mini window lands: the corner nearest to its centre at release, among the corners
 * that do not overlap Properties. When every corner overlaps, the nearest corner anyway.
 */
export function snapMiniCorner(
  release: { x: number; y: number },
  mini: Area,
  area: Area,
  propsRect: Rect | null,
  gap = EDGE_GAP,
): MiniCorner {
  return nearestCorner(release, mini, area, propsRect, gap);
}

/** Keeps the mini window's corner if it is free, otherwise the nearest free one (or this one if none). */
export function nearestFreeCorner(
  current: MiniCorner,
  mini: Area,
  area: Area,
  propsRect: Rect | null,
  gap = EDGE_GAP,
): MiniCorner {
  const here = cornerRect(current, mini, area, gap);
  if (!propsRect || !overlaps(here, propsRect)) return current;
  const next = nearestCorner(centre(here), mini, area, propsRect, gap);
  const free = !overlaps(cornerRect(next, mini, area, gap), propsRect);
  return free ? next : current;
}

/**
 * The corner the small window is shown in. `stored` is the user's last snap and is never changed
 * by this: while Properties covers it the window shows in the nearest free corner, and it returns
 * to `stored` as soon as Properties leaves.
 */
export function effectiveMiniCorner(
  stored: MiniCorner,
  area: Area,
  propsRect: Rect | null,
): MiniCorner {
  return nearestFreeCorner(stored, miniSize(area), area, propsRect);
}

// ---- storage ----

const size = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : null;

const oneOf = <T extends string>(v: unknown, all: readonly T[], fallback: T): T =>
  typeof v === 'string' && (all as readonly string[]).includes(v) ? (v as T) : fallback;

function loadSlots(v: unknown): Slots {
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const got = SLOTS.map((s) => o[s]);
    const valid =
      got.every((m) => typeof m === 'string' && (MODULES as readonly string[]).includes(m)) &&
      new Set(got).size === MODULES.length;
    if (valid) return { left: got[0], topRight: got[1], bottomRight: got[2] } as Slots;
  }
  return DEFAULT_SLOTS;
}

function loadRect(v: unknown): Rect | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const num = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? rnd(n) : null);
  const x = num(o.x);
  const y = num(o.y);
  const w = size(o.w);
  const h = size(o.h);
  return x === null || y === null || w === null || h === null ? null : { x, y, w, h };
}

/** Reads the stored layout field by field: a bad field falls back alone, the rest is kept. */
export function loadLayout(): Layout {
  return readLocal(
    LAYOUT_KEY,
    (raw) => {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return DEFAULT_LAYOUT;
      const p = parsed as Record<string, unknown>;
      return {
        sideW: size(p.sideW),
        viewportH: size(p.viewportH),
        splitW: size(p.splitW),
        mode: oneOf(p.mode, MODES, DEFAULT_LAYOUT.mode),
        slots: loadSlots(p.slots),
        primary: oneOf(p.primary, ['plan', 'view3d'] as const, DEFAULT_LAYOUT.primary),
        prevMode: oneOf(p.prevMode, MODES, DEFAULT_LAYOUT.prevMode),
        propsRect: loadRect(p.propsRect),
        miniCorner: oneOf(p.miniCorner, CORNERS, DEFAULT_LAYOUT.miniCorner),
      };
    },
    DEFAULT_LAYOUT,
  );
}

/** Per-device convenience only: a failed write is ignored. */
export function saveLayout(layout: Layout): void {
  writeLocal(LAYOUT_KEY, JSON.stringify(layout));
}
