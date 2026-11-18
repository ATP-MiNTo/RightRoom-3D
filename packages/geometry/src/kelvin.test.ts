import { describe, expect, it } from 'vitest';
import { MOON_TINT, kelvinToLinearRgb, tintRgb } from './kelvin';

describe('kelvinToLinearRgb', () => {
  it('scales the brightest channel to 1 over the whole app range', () => {
    for (let k = 1800; k <= 10000; k += 100) {
      const c = kelvinToLinearRgb(k);
      expect(Math.max(c.r, c.g, c.b)).toBeCloseTo(1, 10);
      expect(Math.min(c.r, c.g, c.b)).toBeGreaterThanOrEqual(0);
    }
  });

  it('is orange at 2700 K: red leads, blue is weakest', () => {
    const c = kelvinToLinearRgb(2700);
    expect(c.r).toBe(1);
    expect(c.g).toBeGreaterThan(0.3);
    expect(c.g).toBeLessThan(0.55);
    expect(c.b).toBeLessThan(0.2);
  });

  it('is close to neutral at 6500 K', () => {
    const c = kelvinToLinearRgb(6500);
    expect(c.r).toBe(1);
    expect(c.g).toBeGreaterThan(0.9);
    expect(c.b).toBeGreaterThan(0.95);
  });

  it('is blue at 10000 K: blue leads', () => {
    const c = kelvinToLinearRgb(10000);
    expect(c.b).toBe(1);
    expect(c.r).toBeLessThan(0.7);
  });

  it('moves from warm to cool as the temperature rises', () => {
    const warm = kelvinToLinearRgb(2700);
    const day = kelvinToLinearRgb(5000);
    const cool = kelvinToLinearRgb(6500);
    expect(warm.b).toBeLessThan(day.b);
    expect(day.b).toBeLessThan(cool.b);
    expect(warm.g).toBeLessThan(day.g);
  });

  it('clamps a temperature outside the fit instead of returning garbage', () => {
    expect(kelvinToLinearRgb(100)).toEqual(kelvinToLinearRgb(1667));
    expect(kelvinToLinearRgb(90000)).toEqual(kelvinToLinearRgb(25000));
  });

  it('tints a colour channel by channel', () => {
    const base = kelvinToLinearRgb(4100);
    const moon = tintRgb(base, MOON_TINT);
    expect(moon.b / moon.r).toBeGreaterThan(base.b / base.r);
    // the result keeps its brightest channel at 1, and the Moon colour is blue
    expect(Math.max(moon.r, moon.g, moon.b)).toBeCloseTo(1, 12);
    expect(moon.b).toBe(1);
    expect(moon.r).toBeLessThan(0.6);
    expect(tintRgb({ r: 1, g: 1, b: 1 }, MOON_TINT).b).toBe(1);
    expect(tintRgb({ r: 0, g: 0, b: 0 }, MOON_TINT)).toEqual({ r: 0, g: 0, b: 0 });
  });
});
