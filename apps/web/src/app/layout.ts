export const PLAN_MIN = 320;
export const SIDE_MIN = 320;
export const VIEWPORT_MIN = 200;
export const PANEL_MIN = 200;
export const DIVIDER_SIZE = 6;

const LAYOUT_KEY = 'rp.layout';

/** Pane sizes in px. null keeps the stylesheet's default for that pane. */
export interface Layout {
  sideW: number | null;
  viewportH: number | null;
}

export const DEFAULT_LAYOUT: Layout = { sideW: null, viewportH: null };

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

const size = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : null;

export function loadLayout(): Layout {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const p = parsed as Record<string, unknown>;
        return { sideW: size(p.sideW), viewportH: size(p.viewportH) };
      }
    }
  } catch {
    // storage blocked or corrupt: fall back to the default layout
  }
  return DEFAULT_LAYOUT;
}

export function saveLayout(layout: Layout): void {
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    // per-device convenience only
  }
}
