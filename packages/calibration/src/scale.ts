import type { Mm } from '@rp/units';

/** Texture repeats per UV unit. UVs are world metres, so one repeat spans `realSize` millimetres. */
export function textureRepeat(realSize: { w: Mm; h: Mm }): { x: number; y: number } {
  return { x: 1000 / realSize.w, y: 1000 / realSize.h };
}

/** How many tiles of `tileMm` fit across `lengthMm`. */
export const tilesAcross = (lengthMm: Mm, tileMm: Mm): number => lengthMm / tileMm;
