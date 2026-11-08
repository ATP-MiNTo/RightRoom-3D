import { tiltedExtent, type TiltedExtent } from '@rp/geometry';
import type { Rot3, Size, Vec3 } from '@rp/schema';
import { roundMm } from '@rp/units';

/** Yaw in [0, 360). */
export const normalizeDeg = (d: number): number => ((d % 360) + 360) % 360;

export function stepYaw(current: number, step: number, dir: 1 | -1): number {
  return normalizeDeg(Math.round((current + dir * step) * 1000) / 1000);
}

/**
 * Rotates a plan position about `centre` by `deg`, using the same sense as an object's yaw
 * (positive turns local +x towards -z), so a group rotates the way its members do.
 */
export function rotateAbout(
  p: { x: number; z: number },
  centre: { x: number; z: number },
  deg: number,
): { x: number; z: number } {
  const t = (deg * Math.PI) / 180;
  const dx = p.x - centre.x;
  const dz = p.z - centre.z;
  return {
    x: roundMm(centre.x + dx * Math.cos(t) + dz * Math.sin(t)),
    z: roundMm(centre.z - dx * Math.sin(t) + dz * Math.cos(t)),
  };
}

export interface AlignBox {
  id: string;
  min: number;
  max: number;
}

/** New centre positions along one axis that line the boxes up on their min edge, centre or max edge. */
export function alignAxis(
  boxes: readonly AlignBox[],
  mode: 'min' | 'center' | 'max',
): Record<string, number> {
  if (boxes.length === 0) return {};
  const lo = Math.min(...boxes.map((b) => b.min));
  const hi = Math.max(...boxes.map((b) => b.max));
  const out: Record<string, number> = {};
  for (const b of boxes) {
    const half = (b.max - b.min) / 2;
    const centre = (b.min + b.max) / 2;
    const target = mode === 'min' ? lo + half : mode === 'max' ? hi - half : (lo + hi) / 2;
    out[b.id] = roundMm(target - centre);
  }
  return out;
}

export const addVec = (a: Vec3, b: Partial<Vec3>): Vec3 => ({
  x: a.x + (b.x ?? 0),
  y: a.y + (b.y ?? 0),
  z: a.z + (b.z ?? 0),
});

/** Conservative plan box and height range of an object, from its size and lean (see `tiltedExtent`). */
export const extentOf = (size: Size, rotation: Rot3): TiltedExtent =>
  tiltedExtent(size, rotation.x, rotation.z);

/** True when the object leans, so its footprint is larger than its parts' boxes. */
export const isLeaning = (rotation: Rot3): boolean => rotation.x !== 0 || rotation.z !== 0;
