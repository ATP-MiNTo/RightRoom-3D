import type { Size } from '@rp/schema';
import { roundMm, type Mm } from '@rp/units';

export interface SizeMetres {
  w: number;
  d: number;
  h: number;
}

export type Target = { w?: Mm; d?: Mm; h?: Mm };

/**
 * Real size in mm from a model's bounds (metres, glTF convention) and what the user typed.
 * Typed values are returned untouched. With `keepRatio` the first typed axis drives a uniform
 * scale for the rest; without it, untyped axes keep the model's own size.
 */
export function scaleFromTarget(bounds: SizeMetres, target: Target, keepRatio: boolean): Size {
  const natural = { w: bounds.w * 1000, d: bounds.d * 1000, h: bounds.h * 1000 };
  const typed = (['w', 'd', 'h'] as const).filter((k) => target[k] !== undefined);
  if (typed.some((k) => natural[k] <= 0))
    throw new RangeError('The model has no extent on a typed axis');
  let factor = 1;
  if (keepRatio && typed.length > 0) {
    const k = typed[0]!;
    factor = target[k]! / natural[k];
  }
  const pick = (k: 'w' | 'd' | 'h'): Mm => target[k] ?? roundMm(natural[k] * factor);
  return { w: pick('w'), d: pick('d'), h: pick('h') };
}
