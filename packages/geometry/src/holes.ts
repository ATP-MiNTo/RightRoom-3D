import type { Rect } from './types';

/** `r` minus `hole`, as up to four rectangles that do not overlap. */
export function subtractRect(r: Rect, hole: Rect): Rect[] {
  const u0 = Math.max(r.u0, hole.u0);
  const u1 = Math.min(r.u1, hole.u1);
  const h0 = Math.max(r.h0, hole.h0);
  const h1 = Math.min(r.h1, hole.h1);
  if (u1 <= u0 || h1 <= h0) return [r];
  const out: Rect[] = [];
  if (r.u0 < u0) out.push({ u0: r.u0, u1: u0, h0: r.h0, h1: r.h1 });
  if (u1 < r.u1) out.push({ u0: u1, u1: r.u1, h0: r.h0, h1: r.h1 });
  if (r.h0 < h0) out.push({ u0, u1, h0: r.h0, h1: h0 });
  if (h1 < r.h1) out.push({ u0, u1, h0: h1, h1: r.h1 });
  return out;
}

export function subtractHoles(r: Rect, holes: readonly Rect[]): Rect[] {
  let rects: Rect[] = [r];
  for (const hole of holes) rects = rects.flatMap((x) => subtractRect(x, hole));
  return rects;
}
