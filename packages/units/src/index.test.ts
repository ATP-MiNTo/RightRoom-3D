import { describe, expect, it } from 'vitest';
import {
  LengthParseError,
  assertMm,
  formatArea,
  formatLength,
  formatLengthValue,
  parseLength,
  roundMm,
  toMetres,
  tryParseLength,
} from './index';

describe('assertMm', () => {
  it('accepts integers', () => {
    expect(assertMm(4000)).toBe(4000);
    expect(assertMm(-5)).toBe(-5);
  });
  it('rejects fractions and non-finite values', () => {
    expect(() => assertMm(1.5, 'width')).toThrow(/width/);
    expect(() => assertMm(Number.NaN)).toThrow();
    expect(() => assertMm(Infinity)).toThrow();
  });
});

describe('roundMm', () => {
  it('rounds half away from zero', () => {
    expect(roundMm(0.5)).toBe(1);
    expect(roundMm(-0.5)).toBe(-1);
    expect(roundMm(2.4)).toBe(2);
    expect(roundMm(-2.6)).toBe(-3);
  });
  it('never returns negative zero', () => {
    expect(Object.is(roundMm(-0.2), 0)).toBe(true);
  });
});

describe('parseLength', () => {
  it('defaults to centimetres', () => {
    expect(parseLength('400')).toBe(4000);
    expect(parseLength('35.5')).toBe(355);
  });
  it('honours unit suffixes in any case', () => {
    expect(parseLength('4.35 m')).toBe(4350);
    expect(parseLength('120mm')).toBe(120);
    expect(parseLength('12 CM')).toBe(120);
    expect(parseLength('0.5mm')).toBe(1);
  });
  it('accepts signs and a custom default unit', () => {
    expect(parseLength('+20')).toBe(200);
    expect(parseLength('-20 cm')).toBe(-200);
    expect(parseLength('7', 'mm')).toBe(7);
    expect(parseLength('2', 'm')).toBe(2000);
  });
  it('rejects malformed input', () => {
    for (const bad of ['', '  ', 'abc', '1,5', '1 2', '10 ft', '1.', '.5', '--3']) {
      expect(() => parseLength(bad)).toThrow(LengthParseError);
      expect(tryParseLength(bad)).toBeNull();
    }
  });
});

describe('formatLength', () => {
  it('formats centimetres with a trimmed decimal', () => {
    expect(formatLength(4000)).toBe('400 cm');
    expect(formatLength(355)).toBe('35.5 cm');
    expect(formatLength(-5)).toBe('-0.5 cm');
    expect(formatLength(0)).toBe('0 cm');
  });
  it('round-trips through parseLength', () => {
    for (let n = -20000; n <= 20000; n++) expect(parseLength(formatLength(n))).toBe(n);
  });
});

describe('toMetres', () => {
  it('divides by 1000', () => {
    expect(toMetres(2500)).toBe(2.5);
  });
});

describe('formatLengthValue', () => {
  it('gives the centimetre number without a unit', () => {
    expect(formatLengthValue(3550)).toBe('355');
    expect(formatLengthValue(355)).toBe('35.5');
    expect(formatLengthValue(-25)).toBe('-2.5');
    expect(formatLengthValue(-0.4)).toBe('0');
    expect(formatLengthValue(0)).toBe('0');
  });
  it('rounds fractional input the same way as formatLength', () => {
    for (const mm of [354.6, 354.4, 0.4, -0.4, 1234.5, 99.95]) {
      expect(formatLength(mm)).toBe(`${formatLengthValue(mm)} cm`);
    }
    expect(formatLengthValue(354.6)).toBe('35.5');
  });
});

describe('formatArea', () => {
  it('gives square metres with 2 decimals', () => {
    expect(formatArea(14_000_000)).toBe('14.00 m²');
    expect(formatArea(13_260_000)).toBe('13.26 m²');
    expect(formatArea(0)).toBe('0.00 m²');
  });
  it('rounds to the nearest hundredth', () => {
    expect(formatArea(1_234_567)).toBe('1.23 m²');
    expect(formatArea(1_236_000)).toBe('1.24 m²');
  });
  it('keeps a sign only when the rounded value is not zero', () => {
    expect(formatArea(-2_500_000)).toBe('-2.50 m²');
    expect(formatArea(-1)).toBe('0.00 m²');
  });
});
