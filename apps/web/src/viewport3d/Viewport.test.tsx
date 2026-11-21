import { act, cleanup, render, screen } from '@testing-library/react';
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
vi.mock('./Cameras', () => ({ CameraControls: () => null, CameraFit: () => null }));
vi.mock('../store/selectors', () => ({ useObjectIds: () => [] }));
// stands in for the lazy effect composer chunk
vi.mock('./AmbientOcclusion', () => ({
  default: ({ level, reflections }: { level: string; reflections: number | null }) => (
    <div data-testid="ao-composer" data-level={level} data-reflections={String(reflections)} />
  ),
}));

import { useUiStore } from '../store/uiStore';
import Viewport from './Viewport';

afterEach(() => {
  cleanup();
  invalidate.mockClear();
  useFrame.mockClear();
  useUiStore.setState({ quality: 3, qualityCap: null, cameraMode: 'orbit' });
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

  it('mounts no effect composer at levels 1 and 2, the light one at 3 and the full one at 4 and 5', async () => {
    useUiStore.setState({ quality: 1 });
    render(<Viewport redrawKey="a" />);
    // the plain render path: antialiased canvas, nothing composed
    expect(canvas.props).toMatchObject({ gl: { antialias: true } });
    expect(screen.queryByTestId('ao-composer')).toBeNull();

    act(() => useUiStore.setState({ quality: 2 }));
    expect(screen.queryByTestId('ao-composer')).toBeNull();

    act(() => useUiStore.setState({ quality: 3 }));
    expect(await screen.findByTestId('ao-composer')).toHaveAttribute('data-level', 'low');

    act(() => useUiStore.setState({ quality: 4 }));
    expect(screen.getByTestId('ao-composer')).toHaveAttribute('data-level', 'high');
    act(() => useUiStore.setState({ quality: 5 }));
    expect(screen.getByTestId('ao-composer')).toHaveAttribute('data-level', 'high');

    act(() => useUiStore.setState({ quality: 2 }));
    expect(screen.queryByTestId('ao-composer')).toBeNull();
  });

  it('asks the composer for screen-space reflections at levels 4 and 5 only', async () => {
    useUiStore.setState({ quality: 3 });
    render(<Viewport redrawKey="a" />);
    const composer = () => screen.getByTestId('ao-composer');
    await screen.findByTestId('ao-composer');
    expect(composer()).toHaveAttribute('data-reflections', 'null');
    act(() => useUiStore.setState({ quality: 4 }));
    expect(composer()).toHaveAttribute('data-reflections', '4');
    act(() => useUiStore.setState({ quality: 5 }));
    expect(composer()).toHaveAttribute('data-reflections', '5');
    act(() => useUiStore.setState({ quality: 3 }));
    expect(composer()).toHaveAttribute('data-reflections', 'null');
  });

  it('keeps the effect composer through camera mode changes', async () => {
    useUiStore.setState({ quality: 4 });
    render(<Viewport redrawKey="a" />);
    const composer = await screen.findByTestId('ao-composer');
    act(() => useUiStore.setState({ cameraMode: 'top' }));
    expect(screen.getByTestId('ao-composer')).toBe(composer);
    act(() => useUiStore.setState({ cameraMode: 'walk' }));
    expect(screen.getByTestId('ao-composer')).toBe(composer);
  });

  it('mounts the effect composer for the level in use, so a guard drop removes or lightens it and its reflections', async () => {
    useUiStore.setState({ quality: 4, qualityCap: null });
    render(<Viewport redrawKey="a" />);
    expect(await screen.findByTestId('ao-composer')).toHaveAttribute('data-level', 'high');

    expect(screen.getByTestId('ao-composer')).toHaveAttribute('data-reflections', '4');

    act(() => useUiStore.setState({ qualityCap: 3 }));
    expect(screen.getByTestId('ao-composer')).toHaveAttribute('data-level', 'low');
    expect(screen.getByTestId('ao-composer')).toHaveAttribute('data-reflections', 'null');

    act(() => useUiStore.setState({ qualityCap: 2 }));
    expect(screen.queryByTestId('ao-composer')).toBeNull();

    // choosing a level clears the cap, and the composer comes back
    act(() => useUiStore.getState().setQuality(4));
    expect(await screen.findByTestId('ao-composer')).toHaveAttribute('data-level', 'high');
    expect(screen.getByTestId('ao-composer')).toHaveAttribute('data-reflections', '4');

    // a guard drop from 5 keeps reflections, at the level 4 settings
    act(() => useUiStore.setState({ quality: 5, qualityCap: 4 }));
    expect(screen.getByTestId('ao-composer')).toHaveAttribute('data-reflections', '4');
  });

  it('can take focus, so the walk keys reach it', () => {
    render(<Viewport redrawKey="a" />);
    expect(canvas.props).toMatchObject({ tabIndex: 0, 'aria-label': '3D view' });
  });

  it('makes its camera with the up vector of the camera mode it opens in', () => {
    render(<Viewport redrawKey="a" />);
    expect(canvas.props!.camera).toMatchObject({ up: [0, 1, 0], fov: 50 });
    cleanup();
    useUiStore.setState({ cameraMode: 'top' });
    render(<Viewport redrawKey="a" />);
    expect(canvas.props!.camera).toMatchObject({ up: [0, 0, -1] });
  });
});
