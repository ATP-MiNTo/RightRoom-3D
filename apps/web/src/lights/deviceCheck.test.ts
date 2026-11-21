import { describe, expect, it } from 'vitest';
import { pickStartQuality, PHONE_SCREEN_MAX, type DeviceSignals } from './deviceCheck';

const laptop: DeviceSignals = {
  renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
  coarsePointer: false,
  screenShort: 1080,
  cores: 8,
};

describe('pickStartQuality', () => {
  it('picks 3 on an ordinary device', () => {
    expect(pickStartQuality(laptop)).toBe(3);
    expect(pickStartQuality({ ...laptop, renderer: null, cores: null, screenShort: null })).toBe(3);
  });

  it('picks 1 on a software renderer', () => {
    for (const renderer of [
      'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
      'Google SwiftShader',
      'llvmpipe (LLVM 15.0.7, 256 bits)',
      'Mesa softpipe',
      'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)',
    ]) {
      expect(pickStartQuality({ ...laptop, renderer }), renderer).toBe(1);
    }
  });

  it('picks 2 on a phone: a coarse pointer and a small screen', () => {
    expect(pickStartQuality({ ...laptop, coarsePointer: true, screenShort: 390 })).toBe(2);
    expect(
      pickStartQuality({ ...laptop, coarsePointer: true, screenShort: PHONE_SCREEN_MAX }),
    ).toBe(2);
  });

  it('does not treat a touch screen laptop or a tablet as a phone', () => {
    expect(
      pickStartQuality({ ...laptop, coarsePointer: true, screenShort: PHONE_SCREEN_MAX + 1 }),
    ).toBe(3);
    expect(pickStartQuality({ ...laptop, coarsePointer: true, screenShort: null })).toBe(3);
    expect(pickStartQuality({ ...laptop, coarsePointer: false, screenShort: 390 })).toBe(3);
  });

  it('picks 2 with four cores or fewer', () => {
    expect(pickStartQuality({ ...laptop, cores: 4 })).toBe(2);
    expect(pickStartQuality({ ...laptop, cores: 2 })).toBe(2);
    expect(pickStartQuality({ ...laptop, cores: 5 })).toBe(3);
    expect(pickStartQuality({ ...laptop, cores: 0 })).toBe(3);
  });

  it('puts a software renderer before everything else, and never picks 4 or 5', () => {
    expect(
      pickStartQuality({
        renderer: 'SwiftShader',
        coarsePointer: true,
        screenShort: 390,
        cores: 2,
      }),
    ).toBe(1);
    expect(pickStartQuality({ ...laptop, cores: 64, renderer: 'NVIDIA GeForce RTX 4090' })).toBe(3);
  });
});
