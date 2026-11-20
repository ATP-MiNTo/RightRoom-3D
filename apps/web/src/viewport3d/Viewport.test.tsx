import { act, cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const invalidate = vi.hoisted(() => vi.fn());
const canvas = vi.hoisted(() => ({ props: null as Record<string, unknown> | null }));
const useFrame = vi.hoisted(() => vi.fn());

vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children, ...props }: { children: ReactNode }) => {
    canvas.props = props;
    return <div data-testid="canvas">{children}</div>;
  },
  useThree: (select: (s: unknown) => unknown) =>
    select({ invalidate, camera: {}, controls: null, get: () => ({ internal: { frames: 0 } }) }),
  useFrame,
  addAfterEffect: () => () => undefined,
}));
vi.mock('@react-three/drei', () => ({ OrbitControls: () => null }));
vi.mock('./LevelGeometry', () => ({ LevelGeometry: () => null }));
vi.mock('./Lights', () => ({ Lights: () => null }));
vi.mock('./ObjectMesh', () => ({ ObjectMesh: () => null }));
vi.mock('./MoveObject3d', () => ({ MoveObject3d: () => null }));
vi.mock('./MoveLamp3d', () => ({ MoveLamp3d: () => null }));
vi.mock('./geometryClient', () => ({ startGeometry: () => () => undefined }));
vi.mock('./cameraRig', () => ({ frameCamera: vi.fn() }));
vi.mock('../store/selectors', () => ({ useObjectIds: () => [] }));

import Viewport from './Viewport';
import { useUiStore } from '../store/uiStore';

afterEach(() => {
  cleanup();
  invalidate.mockClear();
  useFrame.mockClear();
  useUiStore.setState({ quality: 3, qualityCap: null });
});

describe('Viewport', () => {
  it('renders on demand', () => {
    render(<Viewport redrawKey="a" />);
    expect(canvas.props).toMatchObject({ frameloop: 'demand' });
  });

  it('asks for a frame on mount and again each time redrawKey changes, and only then', () => {
    const { rerender } = render(<Viewport redrawKey="default" />);
    // The theme background also asks for one frame on mount.
    const onMount = invalidate.mock.calls.length;
    expect(onMount).toBeGreaterThanOrEqual(1);

    rerender(<Viewport redrawKey="default" />);
    expect(invalidate).toHaveBeenCalledTimes(onMount);

    rerender(<Viewport redrawKey="fullscreen" />);
    expect(invalidate).toHaveBeenCalledTimes(onMount + 1);
  });

  it('feeds the frame guard at priority 0, so it never takes over rendering', () => {
    render(<Viewport redrawKey="a" />);
    expect(useFrame).toHaveBeenCalled();
    for (const call of useFrame.mock.calls) expect(call[1] ?? 0).toBe(0);
  });

  it('sets the pixel ratio from the level in use, lowered by the guard', () => {
    useUiStore.setState({ quality: 3, qualityCap: null });
    const { rerender } = render(<Viewport redrawKey="a" />);
    expect(canvas.props).toMatchObject({ dpr: 1 });
    act(() => useUiStore.setState({ qualityCap: 1 }));
    rerender(<Viewport redrawKey="a" />);
    expect(canvas.props).toMatchObject({ dpr: 0.5 });
  });
});
