/** Beams narrower than this count as this wide when a lamp's lumens are spread over its cone. */
export const MIN_CONE_DEG = 20;

/** The nearest a lamp is taken to be to the surface it lights, metres (keeps 1/h^2 finite). */
const MIN_HEIGHT_M = 0.1;

export type LampBeam =
  { shape: 'point' } | { shape: 'cone'; beamDeg: number } | { shape: 'strip'; lengthM: number };

/** Luminous intensity in candela straight down for a point lamp or a cone; strips have none. */
export function intensityCd(beam: LampBeam, lumens: number): number {
  if (beam.shape === 'point') return lumens / (4 * Math.PI);
  if (beam.shape === 'cone') {
    const half = (Math.max(MIN_CONE_DEG, beam.beamDeg) / 2) * (Math.PI / 180);
    return lumens / (2 * Math.PI * (1 - Math.cos(half)));
  }
  return 0;
}

/**
 * Illuminance in lux on a horizontal surface straight below a lamp `heightM` above it, ignoring
 * walls and ambient light. A point lamp is I = lumens / (4 pi) cd and E = I / h^2. A spot or a
 * pendant puts its lumens into the cone: I = lumens / (2 pi (1 - cos(half angle))). An LED strip
 * is an area source facing down: its lumens spread over a patch of floor as long as the strip plus
 * the reach on either side and as wide as that reach, (L + 2h) by 2h, so E = lumens / ((L + 2h) 2h).
 * It is an estimate of the spot below the lamp, not a room average.
 */
export function illuminanceBelow(beam: LampBeam, lumens: number, heightM: number): number {
  const h = Math.max(MIN_HEIGHT_M, heightM);
  if (beam.shape === 'strip') return lumens / ((beam.lengthM + 2 * h) * 2 * h);
  return intensityCd(beam, lumens) / (h * h);
}
