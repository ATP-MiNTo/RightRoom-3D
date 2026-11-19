import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const invalidate = vi.hoisted(() => vi.fn());
const canvas = vi.hoisted(() => ({ props: null as Record<string, unknown> | null }));

vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children, ...props }: { children: ReactNode }) => {
    canvas.props = props;
    return <div data-testid="canvas">{children}</div>;
  },
  useThree: (select: (s: unknown) => unknown) => select({ invalidate, camera: {}, controls: null }),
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

afterEach(() => {
  cleanup();
  invalidate.mockClear();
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
});
