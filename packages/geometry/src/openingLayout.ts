import {
  openingActiveLeaf,
  openingFixedPanel,
  openingLeafSplit,
  openingPanels,
  type Opening,
} from '@rp/schema';

/** A hinged leaf of a double door, as a span in the opening's own coordinates (0 to width). */
export interface LeafSpan {
  /** The jamb the leaf is hinged on: 'start' is the wall start side. */
  hinge: 'start' | 'end';
  u0: number;
  u1: number;
}

/**
 * The two leaves of a double door, start side first. The active leaf is the wider one (equal at
 * a 50 percent split). Widths are whole mm.
 */
export function doubleDoorLeaves(
  o: Pick<Opening, 'width' | 'activeLeaf' | 'leafSplit'>,
  width: number = o.width,
): [LeafSpan, LeafSpan] {
  const active = Math.round((width * openingLeafSplit(o)) / 100);
  const startWidth = openingActiveLeaf(o) === 'left' ? active : width - active;
  return [
    { hinge: 'start', u0: 0, u1: startWidth },
    { hinge: 'end', u0: startWidth, u1: width },
  ];
}

/** One sliding panel, as a span in the opening's own coordinates (0 to width). */
export interface PanelSpan {
  u0: number;
  u1: number;
  /** Which of the two lanes across the wall thickness the panel runs in: alternates 0, 1, 0... */
  lane: 0 | 1;
  fixed: boolean;
  /** Which way a sliding panel opens: -1 towards the wall start, +1 towards its end, 0 if fixed. */
  slides: -1 | 0 | 1;
}

/**
 * The panels of a sliding door or window, start side first. They slide over the fixed panel, so
 * they move towards it. With no fixed panel the start half slides towards the start and the rest
 * towards the end.
 */
export function slidingPanels(
  o: Pick<Opening, 'width' | 'panels' | 'fixedPanel'>,
  width: number = o.width,
): PanelSpan[] {
  const n = openingPanels(o);
  const fixed = openingFixedPanel(o);
  const each = width / n;
  return Array.from({ length: n }, (_, i): PanelSpan => {
    const isFixed = (fixed === 'left' && i === 0) || (fixed === 'right' && i === n - 1);
    const slides = isFixed ? 0 : fixed === 'left' ? -1 : fixed === 'right' ? 1 : i < n / 2 ? -1 : 1;
    return {
      u0: i * each,
      u1: (i + 1) * each,
      lane: (i % 2) as 0 | 1,
      fixed: isFixed,
      slides,
    };
  });
}
