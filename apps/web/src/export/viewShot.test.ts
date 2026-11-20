import { describe, expect, it } from 'vitest';
import { checkShotSize, deviceShotLimit, MAX_SHOT_SIDE } from './viewShot';

describe('3D screenshot size', () => {
  it('takes whole pixels within the caps', () => {
    expect(checkShotSize(2560, 1440)).toEqual({ ok: true, width: 2560, height: 1440 });
    expect(checkShotSize(MAX_SHOT_SIDE, 16)).toMatchObject({ ok: true });
  });

  it('refuses fractions, tiny and huge sides, and too many pixels', () => {
    expect(checkShotSize(1920.5, 1080)).toMatchObject({ ok: false });
    expect(checkShotSize(Number.NaN, 1080)).toMatchObject({ ok: false });
    const message = (w: number, h: number) => {
      const r = checkShotSize(w, h);
      return r.ok ? '' : r.message;
    };
    expect(message(8, 1080)).toContain('at least');
    expect(message(MAX_SHOT_SIDE + 1, 1080)).toContain('at most');
    expect(message(8000, 8000)).toContain('megapixels');
  });

  it("says when the graphics card's limit is smaller than the size", () => {
    expect(deviceShotLimit(3840, 2160, 4096)).toBeNull();
    expect(deviceShotLimit(3840, 2160, 2048)).toContain('2048');
  });
});
