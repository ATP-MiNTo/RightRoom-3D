import type { OpeningKind } from '@rp/schema';

/** The readable name of each opening kind, in the order the pickers list them. */
export const OPENING_KIND_LABEL: Record<OpeningKind, string> = {
  swingDoor: 'Swing door',
  slidingDoor: 'Sliding door',
  doubleDoor: 'Double door',
  fixedWindow: 'Fixed window',
  casementWindow: 'Casement window',
  slidingWindow: 'Sliding window',
};

export const OPENING_KINDS = Object.entries(OPENING_KIND_LABEL) as [OpeningKind, string][];
