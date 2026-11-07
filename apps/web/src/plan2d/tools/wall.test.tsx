import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { drawWall } from '../../store/actions';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { usePlanView } from '../viewStore';
import { useWallTool, wallTool } from './wall';

const Overlay = wallTool.Overlay;

const pointer = (x: number, y: number, alt = false) => ({
  mm: { x, y },
  px: { x: 0, y: 0 },
  target: null,
  ctrl: false,
  shift: false,
  alt,
  button: 0,
});

function mount() {
  return render(
    <svg>
      <Overlay />
    </svg>,
  );
}

beforeEach(() => {
  useProjectStore.getState().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ planGrid: 10, wallThickness: 100 });
  usePlanView.setState({ scale: 0.1, originX: 0, originY: 0 });
  wallTool.cancel();
  // Top wall 1000..5100 and left wall 1000..4600, meeting at (1000, 1000).
  drawWall({ x: 1000, y: 1000 }, { x: 5100, y: 1000 }, 100);
  drawWall({ x: 1000, y: 1000 }, { x: 1000, y: 4600 }, 100);
});

describe('wall tool overlay', () => {
  it('shows nothing until the pointer has moved', () => {
    mount();
    expect(screen.queryByTestId('wall-snap-marker')).toBeNull();
    expect(screen.queryByTestId('wall-length-input')).toBeNull();
  });

  it('marks a corner before the first click', () => {
    mount();
    act(() => wallTool.move(pointer(1050, 1040)));
    expect(screen.getByTestId('wall-snap-marker')).toHaveAttribute('data-kind', 'node');
    expect(screen.queryByTestId('wall-length-input')).toBeNull();
  });

  it('shows the distance from the corner and the input when hovering a wall', () => {
    mount();
    act(() => wallTool.move(pointer(2000, 1030)));
    expect(screen.getByTestId('wall-snap-marker')).toHaveAttribute('data-kind', 'wall');
    expect(screen.getByTestId('wall-snap-label')).toHaveTextContent('95 cm from corner');
    expect(screen.getByTestId('wall-length-input')).toBeInTheDocument();
    expect(screen.getByLabelText('Wall length')).toBeInTheDocument();
  });

  it('marks a wall midpoint differently from a corner', () => {
    mount();
    act(() => wallTool.move(pointer(3040, 1030)));
    expect(screen.getByTestId('wall-snap-marker')).toHaveAttribute('data-kind', 'midpoint');
  });

  it('hides the marker for a plain grid position', () => {
    mount();
    act(() => wallTool.move(pointer(3000, 3000)));
    expect(screen.queryByTestId('wall-snap-marker')).toBeNull();
    expect(useWallTool.getState().snap?.kind).toBe('grid');
  });

  it('skips snapping while Alt is held', () => {
    mount();
    act(() => wallTool.move(pointer(1050, 1040, true)));
    expect(useWallTool.getState().snap?.kind).toBe('grid');
  });

  it('skips guides when the alignment-guides helper is off', () => {
    useUiStore.getState().setHelper('alignGuides', false);
    mount();
    act(() => wallTool.move(pointer(1003, 3000)));
    expect(useWallTool.getState().snap?.kind).not.toBe('guide');
    useUiStore.getState().setHelper('alignGuides', true);
  });

  it('shows the inner-face length while drawing', () => {
    mount();
    act(() => wallTool.down(pointer(3000, 3000)));
    act(() => wallTool.move(pointer(4100, 3000)));
    expect(screen.getByTestId('wall-snap-label')).toHaveTextContent('100 cm');
    expect(screen.getByTestId('wall-length-input')).toBeInTheDocument();
  });

  it('places the input beside the marker at any zoom', () => {
    const { container } = mount();
    const offset = (scale: number) => {
      usePlanView.setState({ scale });
      act(() => wallTool.move(pointer(2000, 1010)));
      const fo = container.querySelector('foreignObject')!;
      const marker = useWallTool.getState().snap!.point;
      return {
        dx: (Number(fo.getAttribute('x')) - marker.x) * scale,
        dy: (Number(fo.getAttribute('y')) - marker.y) * scale,
      };
    };
    for (const scale of [0.05, 0.5]) {
      const { dx, dy } = offset(scale);
      expect(dx).toBeCloseTo(14);
      expect(dy).toBeCloseTo(7);
    }
  });

  it('commits a typed distance along the wall as the chain start', () => {
    mount();
    act(() => wallTool.move(pointer(2000, 1030)));
    const input = screen.getByTestId('wall-length-input');
    fireEvent.change(input, { target: { value: '120' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(useWallTool.getState().start).toEqual({ x: 2250, y: 1000 });
  });

  it('reports a distance outside the wall', () => {
    mount();
    act(() => wallTool.move(pointer(2000, 1030)));
    const input = screen.getByTestId('wall-length-input');
    fireEvent.change(input, { target: { value: '900' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(useWallTool.getState().start).toBeNull();
    expect(screen.getByText('That distance is outside the wall')).toBeInTheDocument();
  });

  it('keeps typed axis lengths working away from walls', () => {
    mount();
    act(() => wallTool.down(pointer(3000, 3000)));
    act(() => wallTool.move(pointer(3600, 3000)));
    const input = screen.getByTestId('wall-length-input');
    fireEvent.change(input, { target: { value: '100' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(
      Object.values(useProjectStore.getState().project.nodes).map((n) => n.pos),
    ).toContainEqual({
      x: 4100,
      y: 3000,
    });
  });
});
