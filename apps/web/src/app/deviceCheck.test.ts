import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceSignals } from '../lights/deviceCheck';
import { useUiStore } from '../store/uiStore';
import { readDeviceSignals, runDeviceCheck } from './deviceCheck';

const KEY = 'rp.quality';
const swiftShader: DeviceSignals = {
  renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)',
  coarsePointer: false,
  screenShort: 1080,
  cores: 8,
};

beforeEach(() => {
  localStorage.clear();
  useUiStore.setState({ quality: 3, qualityCap: null, guardNotice: null, guardOff: false });
});
afterEach(() => vi.restoreAllMocks());

describe('runDeviceCheck', () => {
  it('stores 1 for a SwiftShader renderer on first load', () => {
    expect(runDeviceCheck(() => swiftShader, '')).toBe(1);
    expect(useUiStore.getState().quality).toBe(1);
    expect(localStorage.getItem(KEY)).toBe('1');
  });

  it('does nothing when a level is stored, even an invalid one', () => {
    for (const stored of ['4', 'junk']) {
      localStorage.setItem(KEY, stored);
      const read = vi.fn(() => swiftShader);
      expect(runDeviceCheck(read, '')).toBeNull();
      expect(read).not.toHaveBeenCalled();
      expect(useUiStore.getState().quality).toBe(3);
      expect(localStorage.getItem(KEY)).toBe(stored);
    }
  });

  it('runs once: the stored result is an ordinary choice afterwards', () => {
    expect(runDeviceCheck(() => ({ ...swiftShader, renderer: null, cores: 4 }), '')).toBe(2);
    expect(runDeviceCheck(() => swiftShader, '')).toBeNull();
    expect(useUiStore.getState().quality).toBe(2);
  });
});

describe('readDeviceSignals', () => {
  /** A minimal window with the parts the adapter reads. */
  function fakeWindow(
    gl: unknown,
    over: { cores?: unknown; screen?: { width: number; height: number }; coarse?: boolean } = {},
  ) {
    return {
      navigator: { hardwareConcurrency: over.cores ?? 8 },
      screen: over.screen ?? { width: 1920, height: 1080 },
      matchMedia: (q: string) => ({ matches: q === '(pointer: coarse)' && !!over.coarse }),
      document: { createElement: () => ({ getContext: () => gl }) },
    } as unknown as Window;
  }

  it('reads the unmasked renderer, the pointer, the screen and the cores', () => {
    const lose = vi.fn();
    const gl = {
      RENDERER: 1,
      getExtension: (name: string) =>
        name === 'WEBGL_debug_renderer_info'
          ? { UNMASKED_RENDERER_WEBGL: 2 }
          : { loseContext: lose },
      getParameter: (p: number) => (p === 2 ? 'Google SwiftShader' : 'WebKit WebGL'),
    };
    expect(
      readDeviceSignals(fakeWindow(gl, { coarse: true, screen: { width: 390, height: 844 } })),
    ).toEqual({ renderer: 'Google SwiftShader', coarsePointer: true, screenShort: 390, cores: 8 });
    expect(lose).toHaveBeenCalled();
  });

  it('falls back to the plain renderer string without the debug extension', () => {
    const gl = {
      RENDERER: 1,
      getExtension: () => null,
      getParameter: (p: number) => (p === 1 ? 'WebKit WebGL' : null),
    };
    expect(readDeviceSignals(fakeWindow(gl)).renderer).toBe('WebKit WebGL');
  });

  it('reads nothing it cannot: no WebGL, a throwing context, unknown cores and screen', () => {
    expect(
      readDeviceSignals(fakeWindow(null, { cores: undefined, screen: { width: 0, height: 0 } })),
    ).toEqual({ renderer: null, coarsePointer: false, screenShort: null, cores: 8 });
    const throwing = {
      navigator: { hardwareConcurrency: 'x' },
      screen: { width: 0, height: 0 },
      document: {
        createElement: () => ({
          getContext: () => {
            throw new Error('blocked');
          },
        }),
      },
    } as unknown as Window;
    expect(readDeviceSignals(throwing)).toEqual({
      renderer: null,
      coarsePointer: false,
      screenShort: null,
      cores: null,
    });
  });
});
