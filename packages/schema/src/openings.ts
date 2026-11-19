import type { Opening, OpeningKind } from './types';

/** Door kinds are the ones that reach the floor and interrupt the skirting. */
export const isDoorKind = (kind: OpeningKind): boolean => kind.endsWith('Door');

/** Windows carry glass. No door kind does: a door leaf is an opaque slab. */
export const hasGlass = (kind: OpeningKind): boolean => !isDoorKind(kind);

/** Only windows have an opacity: it is the glass's, and a door leaf is always solid. */
export const hasOpacity = (kind: OpeningKind): boolean => hasGlass(kind);

export const MIN_OPACITY = 0;
export const MAX_OPACITY = 100;
/** Glass is drawn in groups of this many percent, one mesh and material per group. */
export const OPACITY_STEP = 5;
/** From this drawn opacity on, a pane blocks the sun and the moon (shadow maps are binary). */
export const GLASS_CAST_OPACITY = 50;

/** The opacity group a pane is drawn in: the percent rounded to a multiple of `OPACITY_STEP`. */
export const opacityBucket = (percent: number): number =>
  Math.round(percent / OPACITY_STEP) * OPACITY_STEP;

/** Whether a pane of this opacity blocks the sun and the moon. */
export const glassCasts = (percent: number): boolean =>
  opacityBucket(percent) >= GLASS_CAST_OPACITY;

/** Which optional `Opening` fields each kind uses. Every other field is deleted. */
export interface OpeningFields {
  swing: boolean;
  hinge: boolean;
  leaves: boolean;
  panels: boolean;
}

export const KIND_FIELDS: Record<OpeningKind, OpeningFields> = {
  swingDoor: { swing: true, hinge: true, leaves: false, panels: false },
  doubleDoor: { swing: true, hinge: false, leaves: true, panels: false },
  slidingDoor: { swing: false, hinge: false, leaves: false, panels: true },
  fixedWindow: { swing: false, hinge: false, leaves: false, panels: false },
  casementWindow: { swing: true, hinge: true, leaves: false, panels: false },
  slidingWindow: { swing: false, hinge: false, leaves: false, panels: true },
};

/** Swings open on a hinge: has "Opens" (swing door, double door, casement window). */
export const hasSwing = (kind: OpeningKind): boolean => KIND_FIELDS[kind].swing;
/** One leaf with a hinge end (swing door, casement window). */
export const hasHinge = (kind: OpeningKind): boolean => KIND_FIELDS[kind].hinge;
/** Two leaves with an active one (double door). */
export const hasLeaves = (kind: OpeningKind): boolean => KIND_FIELDS[kind].leaves;
/** Sliding panels (sliding door, sliding window). */
export const hasPanels = (kind: OpeningKind): boolean => KIND_FIELDS[kind].panels;

export const MIN_LEAF_SPLIT = 50;
export const MAX_LEAF_SPLIT = 80;

/** Which wall face a door opens towards. A missing value means "in" (the -n side). */
export const openingSwing = (o: Pick<Opening, 'swing'>): 'in' | 'out' => o.swing ?? 'in';

/** Which end of the opening the hinge is on. A missing value means "left". */
export const openingHinge = (o: Pick<Opening, 'hinge'>): 'left' | 'right' => o.hinge ?? 'left';

/** The double-door leaf that opens first. A missing value means "left". */
export const openingActiveLeaf = (o: Pick<Opening, 'activeLeaf'>): 'left' | 'right' =>
  o.activeLeaf ?? 'left';

/** The active leaf's percent of the width. A missing value means 50. */
export const openingLeafSplit = (o: Pick<Opening, 'leafSplit'>): number => o.leafSplit ?? 50;

/** The glass's opacity in percent. A missing value means 0 (clear). */
export const openingOpacity = (o: Pick<Opening, 'opacity'>): number => o.opacity ?? 0;

/** Number of sliding panels. A missing value means 2. */
export const openingPanels = (o: Pick<Opening, 'panels'>): 2 | 3 | 4 => o.panels ?? 2;

/** Which end panel is fixed. A missing value means "none". */
export const openingFixedPanel = (o: Pick<Opening, 'fixedPanel'>): 'left' | 'right' | 'none' =>
  o.fixedPanel ?? 'none';
