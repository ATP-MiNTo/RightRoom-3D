import { create } from 'zustand';
import type { Vec2 } from '@rp/schema';

export interface PlanView {
  /** Pixels per millimetre. */
  scale: number;
  /** Plan coordinate at the top-left corner of the canvas. */
  originX: number;
  originY: number;
  width: number;
  height: number;
  setSize: (w: number, h: number) => void;
  zoomAt: (px: Vec2, factor: number) => void;
  panBy: (dxPx: number, dyPx: number) => void;
  setScale: (scale: number, at?: Vec2) => void;
  fit: (box: { minX: number; minY: number; maxX: number; maxY: number }) => void;
}

const MIN_SCALE = 0.02;
const MAX_SCALE = 2;

export const usePlanView = create<PlanView>()((set, get) => ({
  scale: 0.1,
  originX: -1000,
  originY: -1000,
  width: 800,
  height: 600,
  setSize: (width, height) => set({ width, height }),
  zoomAt: (px, factor) => get().setScale(get().scale * factor, px),
  setScale: (next, at) => {
    const s = get();
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, next));
    const anchor = at ?? { x: s.width / 2, y: s.height / 2 };
    // keep the plan point under the anchor fixed
    const mmX = s.originX + anchor.x / s.scale;
    const mmY = s.originY + anchor.y / s.scale;
    set({ scale, originX: mmX - anchor.x / scale, originY: mmY - anchor.y / scale });
  },
  panBy: (dx, dy) =>
    set((s) => ({ originX: s.originX - dx / s.scale, originY: s.originY - dy / s.scale })),
  fit: (b) => {
    const s = get();
    const w = Math.max(b.maxX - b.minX, 1000);
    const h = Math.max(b.maxY - b.minY, 1000);
    const scale = Math.min(
      MAX_SCALE,
      Math.max(MIN_SCALE, Math.min((s.width * 0.8) / w, (s.height * 0.8) / h)),
    );
    set({
      scale,
      originX: (b.minX + b.maxX) / 2 - s.width / 2 / scale,
      originY: (b.minY + b.maxY) / 2 - s.height / 2 / scale,
    });
  },
}));

export const screenToMm = (
  v: Pick<PlanView, 'scale' | 'originX' | 'originY'>,
  px: number,
  py: number,
): Vec2 => ({
  x: v.originX + px / v.scale,
  y: v.originY + py / v.scale,
});

export const mmToScreen = (v: Pick<PlanView, 'scale' | 'originX' | 'originY'>, p: Vec2): Vec2 => ({
  x: (p.x - v.originX) * v.scale,
  y: (p.y - v.originY) * v.scale,
});
