import type { Opening, OpeningKind } from './types';

/** Door kinds carry a hinge and a swing side; windows do not. */
export const isDoorKind = (kind: OpeningKind): boolean => kind.endsWith('Door');

/** Which wall face a door opens towards. A missing value means "in" (the -n side). */
export const openingSwing = (o: Pick<Opening, 'swing'>): 'in' | 'out' => o.swing ?? 'in';

/** Which end of the opening the hinge is on. A missing value means "left". */
export const openingHinge = (o: Pick<Opening, 'hinge'>): 'left' | 'right' => o.hinge ?? 'left';
