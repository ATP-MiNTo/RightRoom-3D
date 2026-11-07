import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readLocal, writeLocal } from './localPrefs';

const parseJson = (raw: string) => JSON.parse(raw) as { a: number };

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('readLocal', () => {
  it('returns the fallback for a missing key', () => {
    expect(readLocal('k', parseJson, { a: 0 })).toEqual({ a: 0 });
  });

  it('parses a stored value', () => {
    localStorage.setItem('k', '{"a":2}');
    expect(readLocal('k', parseJson, { a: 0 })).toEqual({ a: 2 });
  });

  it('returns the fallback for corrupt JSON', () => {
    localStorage.setItem('k', '{nope');
    expect(readLocal('k', parseJson, { a: 0 })).toEqual({ a: 0 });
  });

  it('returns the fallback when getItem throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readLocal('k', parseJson, { a: 0 })).toEqual({ a: 0 });
  });
});

describe('writeLocal', () => {
  it('returns false when setItem throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    expect(writeLocal('k', 'v')).toBe(false);
  });

  it('round-trips a value', () => {
    expect(writeLocal('k', JSON.stringify({ a: 5 }))).toBe(true);
    expect(readLocal('k', parseJson, { a: 0 })).toEqual({ a: 5 });
  });
});
