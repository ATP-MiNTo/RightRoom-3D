import { describe, expect, it } from 'vitest';
import { createDefaultCalibration, type Material } from '@rp/schema';
import {
  DEFAULT_RELIEF,
  initialDraft,
  realSizeOf,
  sizeFromDraftLine,
  sizeMm,
} from './calibrationDraft';

describe('calibrationDraft', () => {
  it('starts a new material at 60 x 60 cm with relief on and even out off', () => {
    const d = initialDraft(undefined, 'Oak');
    expect(d).toMatchObject({ name: 'Oak', width: '60', height: '60', tiling: 'repeat' });
    expect(d.settings.relief).toBe(DEFAULT_RELIEF);
    expect(d.settings.evenOut).toBe(0);
    expect(realSizeOf(d)).toEqual({ w: 600, h: 600 });
  });

  it('starts a photo material from its stored settings, not sharing them', () => {
    const calibration = {
      ...createDefaultCalibration(),
      hue: 12,
      scale: {
        line: { a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, length: 455 },
      },
    };
    const m: Material = {
      id: 'm',
      name: 'Oak',
      roughness: 0.2,
      source: {
        kind: 'photo',
        originalAssetId: 'o',
        albedoAssetId: 'a',
        realSize: { w: 905, h: 300 },
        tiling: 'stretch',
        calibration,
      },
    };
    const d = initialDraft(m);
    expect(d).toMatchObject({
      name: 'Oak',
      width: '90.5',
      height: '30',
      lineLength: '45.5',
      tiling: 'stretch',
      roughness: 0.2,
    });
    expect(d.settings.hue).toBe(12);
    d.settings.hue = 99;
    expect(calibration.hue).toBe(12);
  });

  it('reads typed sizes as cm unless a unit is given, within limits', () => {
    expect(sizeMm('60')).toBe(600);
    expect(sizeMm('0.5')).toBe(5);
    expect(sizeMm('1.2m')).toBe(1200);
    expect(sizeMm('250 mm')).toBe(250);
    expect(sizeMm('0.4')).toBeNull();
    expect(sizeMm('3000')).toBeNull();
    expect(sizeMm('')).toBeNull();
    expect(realSizeOf({ width: '60', height: 'x' })).toBeNull();
  });

  it('gives no size from a line while the line or its length is missing', () => {
    const d = initialDraft();
    expect(sizeFromDraftLine(d, 100, 100)).toBeNull();
    const withLine = {
      ...d,
      lineLength: '',
      settings: {
        ...d.settings,
        scale: { line: { a: { x: 0, y: 0.5 }, b: { x: 1, y: 0.5 }, length: 1 } },
      },
    };
    expect(sizeFromDraftLine(withLine, 100, 100)).toBeNull();
    expect(sizeFromDraftLine({ ...withLine, lineLength: '60' }, 100, 100)).toEqual({
      width: '60',
      height: '60',
    });
    // a line that gives an absurd size is not accepted
    expect(sizeFromDraftLine({ ...withLine, lineLength: '19000' }, 100, 100)).toBeNull();
  });
});
