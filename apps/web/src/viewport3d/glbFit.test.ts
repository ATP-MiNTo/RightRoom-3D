import { describe, expect, it } from 'vitest';
import { glbFit } from './glbFit';

describe('glbFit', () => {
  it('stretches the model bounds to the part size and centres it', () => {
    const fit = glbFit(
      { size: { x: 1.6, y: 0.6, z: 0.7 }, centre: { x: 0.1, y: 0.3, z: 0 } },
      { x: 2000, y: 850, z: 900 },
    );
    expect(fit.scale[0]).toBeCloseTo(2 / 1.6, 10);
    expect(fit.scale[1]).toBeCloseTo(0.85 / 0.6, 10);
    expect(fit.scale[2]).toBeCloseTo(0.9 / 0.7, 10);
    expect(fit.offset).toEqual([-0.1, -0.3, -0]);
  });

  it('keeps every scale positive and leaves flat axes unscaled', () => {
    const fit = glbFit(
      { size: { x: 1, y: 0, z: 1 }, centre: { x: 0, y: 0, z: 0 } },
      { x: 500, y: 500, z: 500 },
    );
    expect(fit.scale).toEqual([0.5, 1, 0.5]);
  });
});
