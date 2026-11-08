import type { Id } from './types';

export type FaceSide = 'left' | 'right';

/** Key of a wall face in `RoomVariant.faceMaterials`: `<wallId>:<left|right>`. */
export const faceKey = (wallId: Id, side: FaceSide): string => `${wallId}:${side}`;

/** Splits a `faceMaterials` key; null when it is not `<wallId>:<left|right>`. */
export function parseFaceKey(key: string): { wallId: Id; side: FaceSide } | null {
  const parts = key.split(':');
  const [wallId, side] = parts;
  if (parts.length !== 2 || !wallId || (side !== 'left' && side !== 'right')) return null;
  return { wallId, side };
}
