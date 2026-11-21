import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const frame = vi.hoisted(() => ({ cb: null as ((state: unknown, delta: number) => void) | null }));
const built = vi.hoisted(
  () =>
    [] as {
      settings: unknown;
      reflections: unknown;
      render: ReturnType<typeof vi.fn>;
      setSize: ReturnType<typeof vi.fn>;
      dispose: ReturnType<typeof vi.fn>;
    }[],
);
const three = vi.hoisted(() => ({
  gl: {},
  scene: {},
  camera: {},
  size: { width: 800, height: 600 },
  viewport: { dpr: 1 },
  invalidate: () => undefined,
}));

vi.mock('@react-three/fiber', () => ({
  useThree: (select: (s: unknown) => unknown) => select({ ...three, get: () => three }),
  useFrame: (cb: (state: unknown, delta: number) => void) => {
    frame.cb = cb;
  },
}));
vi.mock('./aoComposer', () => ({
  AoComposer: class {
    render = vi.fn();
    setSize = vi.fn();
    dispose = vi.fn();
    constructor(
      _gl: unknown,
      _scene: unknown,
      _camera: unknown,
      settings: unknown,
      reflections: unknown,
    ) {
      built.push({
        settings,
        reflections,
        render: this.render,
        setSize: this.setSize,
        dispose: this.dispose,
      });
    }
  },
}));

import { AO_SETTINGS, SSR_SETTINGS } from '../lights/quality';
import AmbientOcclusion from './AmbientOcclusion';
import { viewComposer } from './captureRegistry';
import { aoState } from './lightRegistry';

afterEach(() => {
  cleanup();
  built.length = 0;
});

describe('AmbientOcclusion', () => {
  it('builds a composer without reflections when none are asked for', () => {
    render(<AmbientOcclusion level="low" />);
    expect(built).toHaveLength(1);
    expect(built[0]!.settings).toBe(AO_SETTINGS.low);
    expect(built[0]!.reflections).toBeNull();
    act(() => frame.cb!({}, 0.016));
    expect(aoState).toMatchObject({ level: 'low', reflections: 'none', reflectionsHalfRes: null });
  });

  it('gives the composer the level 4 and 5 reflection settings and reports them', () => {
    const { rerender } = render(<AmbientOcclusion level="high" reflections={4} />);
    expect(built[0]!.reflections).toBe(SSR_SETTINGS[4]);
    expect(built[0]!.setSize).toHaveBeenCalledWith(800, 600);
    act(() => frame.cb!({}, 0.016));
    expect(built[0]!.render).toHaveBeenCalledTimes(1);
    expect(aoState).toMatchObject({ level: 'high', reflections: 'ssr', reflectionsHalfRes: true });

    // a change of level builds a new composer and disposes the old one
    rerender(<AmbientOcclusion level="high" reflections={5} />);
    expect(built[0]!.dispose).toHaveBeenCalledTimes(1);
    expect(built[1]!.reflections).toBe(SSR_SETTINGS[5]);
    act(() => frame.cb!({}, 0.016));
    expect(aoState).toMatchObject({ reflections: 'ssr', reflectionsHalfRes: false });

    // unmounting disposes it and reports nothing drawn
    cleanup();
    expect(built[1]!.dispose).toHaveBeenCalledTimes(1);
    expect(aoState).toMatchObject({ level: 'none', reflections: 'none', reflectionsHalfRes: null });
  });

  it('offers its composer to the screenshot while mounted, the new one after a level change', () => {
    const { rerender } = render(<AmbientOcclusion level="low" />);
    expect(viewComposer.current).toBeTruthy();
    expect(viewComposer.current!.render).toBe(built[0]!.render);
    rerender(<AmbientOcclusion level="high" reflections={4} />);
    expect(viewComposer.current!.render).toBe(built[1]!.render);
    cleanup();
    expect(viewComposer.current).toBeNull();
  });
});
