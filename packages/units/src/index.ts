/** Integer millimetres. Every stored length is an `Mm`. */
export type Mm = number;
export type LengthUnit = 'mm' | 'cm' | 'm';

export class LengthParseError extends Error {
  constructor(input: string) {
    super(`Cannot read "${input}" as a length`);
    this.name = 'LengthParseError';
  }
}

const FACTOR: Record<LengthUnit, number> = { mm: 1, cm: 10, m: 1000 };
const LENGTH_RE = /^\s*([+-]?\d+(?:\.\d+)?)\s*(mm|cm|m)?\s*$/i;

export function assertMm(n: number, label = 'length'): Mm {
  if (!Number.isInteger(n))
    throw new RangeError(`${label} must be an integer number of mm, got ${n}`);
  return n;
}

/** Rounds half away from zero, and never returns -0. */
export function roundMm(n: number): Mm {
  const r = Math.sign(n) * Math.round(Math.abs(n));
  return r === 0 ? 0 : r;
}

export function tryParseLength(input: string, defaultUnit: LengthUnit = 'cm'): Mm | null {
  const m = LENGTH_RE.exec(input);
  if (!m) return null;
  const unit = (m[2]?.toLowerCase() as LengthUnit | undefined) ?? defaultUnit;
  return roundMm(Number(m[1]) * FACTOR[unit]);
}

export function parseLength(input: string, defaultUnit: LengthUnit = 'cm'): Mm {
  const v = tryParseLength(input, defaultUnit);
  if (v === null) throw new LengthParseError(input);
  return v;
}

/** Centimetres with at most one decimal and no unit, e.g. 3550 -> "355", 355 -> "35.5". */
export function formatLengthValue(mm: Mm): string {
  const cm = (Math.round(mm) / 10).toFixed(1).replace(/\.0$/, '');
  return cm === '-0' ? '0' : cm;
}

/** Centimetres with at most one decimal, e.g. 3550 -> "355 cm", 355 -> "35.5 cm". */
export function formatLength(mm: Mm): string {
  return `${formatLengthValue(mm)} cm`;
}

/** An area in square millimetres as square metres with 2 decimals, e.g. 14000000 -> "14.00 m²". */
export function formatArea(mm2: number): string {
  const m2 = (Math.abs(mm2) / 1_000_000).toFixed(2);
  return `${mm2 < 0 && Number(m2) !== 0 ? '-' : ''}${m2} m²`;
}

/** The only conversion to metres; use it at the three.js boundary. */
export function toMetres(mm: Mm): number {
  return mm / 1000;
}
