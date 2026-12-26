import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDragStore } from '../store/dragStore';
import { useUiStore } from '../store/uiStore';
import { ShadowCache } from './ShadowCache';
import { shadowsDirty } from './shadowMapCache';

const shadowMap = { autoUpdate: true, needsUpdate: false };
vi.mock('@react-three/fiber', () => ({
  useThree: (select: (s: unknown) => unknown) => select({ gl, invalidate: () => {} }),
}));
const gl = { shadowMap };

const initialUi = useUiStore.getState();
const initialDrag = useDragStore.getState();
afterEach(() => {
  useUiStore.setState(initialUi, true);
  useDragStore.setState(initialDrag, true);
});

/** Whether `change` marks the shadow maps for a redraw. */
function marks(change: () => void): boolean {
  shadowMap.needsUpdate = false;
  change();
  return shadowsDirty();
}

describe('ShadowCache', () => {
  it('marks for drag previews that move a caster or change a light, and nothing else', () => {
    render(<ShadowCache />);
    const drag = useDragStore.getState();
    const p = { x: 1, y: 0, z: 1 };
    expect(marks(() => drag.setObjects({ a: p }, [], {}))).toBe(true);
    expect(marks(() => drag.setLightPoses({ l: { position: p } }, []))).toBe(true);
    expect(marks(() => drag.setLightLive('l', { lumens: 1 }))).toBe(true);
    expect(marks(() => useDragStore.setState({ guides: [] }))).toBe(false);
    expect(marks(() => useDragStore.setState({ flags: {} }))).toBe(false);
    expect(marks(() => drag.setOpeningOffset('o', 5))).toBe(false);
  });

  it('marks for the quality level and the time preview, not for the rest of the UI', () => {
    render(<ShadowCache />);
    const set = (s: Partial<ReturnType<typeof useUiStore.getState>>) => () =>
      useUiStore.setState(s);
    expect(marks(set({ quality: 2 }))).toBe(true);
    expect(marks(set({ qualityCap: 1 }))).toBe(true);
    expect(marks(set({ previewDateTime: '2026-06-01T12:00:00Z' }))).toBe(true);
    expect(marks(() => useUiStore.getState().select('object', ['a']))).toBe(false);
    expect(marks(set({ armedObject: 'a' }))).toBe(false);
    expect(marks(set({ propsTab: 'history' as never }))).toBe(false);
    expect(marks(set({ cameraMode: 'walk' }))).toBe(false);
    expect(marks(set({ message: 'hi' }))).toBe(false);
  });
});
