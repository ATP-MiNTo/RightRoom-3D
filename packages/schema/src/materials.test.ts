import { describe, expect, it } from 'vitest';
import {
  SchemaValidationError,
  createColorMaterial,
  createDefaultCalibration,
  parseMaterial,
} from './index';

const photo = (patch: Record<string, unknown> = {}): unknown => ({
  id: 'm2',
  name: 'Tile',
  roughness: 0.3,
  source: {
    kind: 'photo',
    originalAssetId: 'a1',
    albedoAssetId: 'a2',
    realSize: { w: 600, h: 600 },
    tiling: 'repeat',
    calibration: createDefaultCalibration(),
    ...patch,
  },
});

describe('createColorMaterial', () => {
  it('builds a valid colour material with a matte default', () => {
    const m = createColorMaterial('m1', 'Wall paint', '#a1b2c3');
    expect(m).toEqual({
      id: 'm1',
      name: 'Wall paint',
      source: { kind: 'color', hex: '#a1b2c3' },
      roughness: 0.9,
    });
    expect(parseMaterial(m)).toEqual(m);
  });

  it('takes an explicit roughness', () => {
    expect(createColorMaterial('m1', 'Gloss', '#ffffff', 0.1).roughness).toBe(0.1);
  });
});

describe('parseMaterial', () => {
  it('accepts a photo material with default calibration and an optional normal map', () => {
    const m = parseMaterial(photo({ normalAssetId: 'a3' }));
    expect(m.source.kind).toBe('photo');
    expect(parseMaterial(photo())).toBeTruthy();
  });

  it('accepts a calibration with a picked point and a scale line', () => {
    const cal = createDefaultCalibration();
    cal.neutralLight.picked = { x: 0.5, y: 0.5 };
    cal.scale.line = { a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, length: 600 };
    expect(() => parseMaterial(photo({ calibration: cal }))).not.toThrow();
  });

  it('rejects bad hex values', () => {
    for (const hex of ['red', '#abc', '#12345g', 'a1b2c3', '#a1b2c3ff']) {
      expect(() => parseMaterial({ ...createColorMaterial('m', 'x', hex) })).toThrow(
        SchemaValidationError,
      );
    }
  });

  it('rejects roughness outside 0..1', () => {
    expect(() => parseMaterial(createColorMaterial('m', 'x', '#000000', 1.1))).toThrow();
    expect(() => parseMaterial(createColorMaterial('m', 'x', '#000000', -0.1))).toThrow();
  });

  it('rejects non-integer or non-positive real sizes', () => {
    expect(() => parseMaterial(photo({ realSize: { w: 600.5, h: 600 } }))).toThrow();
    expect(() => parseMaterial(photo({ realSize: { w: 0, h: 600 } }))).toThrow();
  });

  it('rejects an unknown source kind, tiling and missing asset ids', () => {
    expect(() => parseMaterial({ ...(photo() as object), source: { kind: 'video' } })).toThrow();
    expect(() => parseMaterial(photo({ tiling: 'wrap' }))).toThrow();
    expect(() => parseMaterial(photo({ albedoAssetId: '' }))).toThrow();
  });

  it('rejects calibration values out of range', () => {
    const bad = (mutate: (c: ReturnType<typeof createDefaultCalibration>) => void) => {
      const c = createDefaultCalibration();
      mutate(c);
      return () => parseMaterial(photo({ calibration: c }));
    };
    expect(bad((c) => (c.evenOut = 1.5))).toThrow();
    expect(bad((c) => (c.relief = -0.1))).toThrow();
    expect(bad((c) => (c.hue = 200))).toThrow();
    expect(bad((c) => (c.saturation = 2))).toThrow();
    expect(bad((c) => (c.seamless.blendWidth = 0.9))).toThrow();
    expect(bad((c) => (c.neutralLight.exposure = 0))).toThrow();
    expect(bad((c) => (c.neutralLight.gain.r = -1))).toThrow();
    expect(bad((c) => (c.perspective.corners[0] = { x: 2, y: 0 }))).toThrow();
    expect(
      bad((c) => (c.scale.line = { a: { x: 0, y: 0 }, b: { x: 1, y: 1 }, length: 1.5 })),
    ).toThrow();
  });

  it('requires exactly four perspective corners', () => {
    const c = createDefaultCalibration();
    const three = { ...c, perspective: { corners: c.perspective.corners.slice(0, 3) } };
    expect(() => parseMaterial(photo({ calibration: three }))).toThrow();
  });

  it('names the failing field in the error', () => {
    expect(() => parseMaterial({ id: 'm' })).toThrow(/name/);
  });
});
