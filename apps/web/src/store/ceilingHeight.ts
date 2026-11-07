import { MAX_CEILING_HEIGHT, MIN_CEILING_HEIGHT } from '@rp/geometry';
import { formatLength } from '@rp/units';

/** The message for a ceiling height outside the allowed range, or null when it is fine. */
export function ceilingHeightError(height: number): string | null {
  if (height >= MIN_CEILING_HEIGHT && height <= MAX_CEILING_HEIGHT) return null;
  return `Ceiling height must be between ${formatLength(MIN_CEILING_HEIGHT)} and ${formatLength(MAX_CEILING_HEIGHT)}`;
}
