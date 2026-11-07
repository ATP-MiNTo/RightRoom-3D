import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { installShortcuts } from '../../app/shortcuts';
import { deleteWalls, drawWall } from '../../store/actions';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { usePlanView } from '../viewStore';
import { commitTypedLength, useWallTool, wallTool } from './wall';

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

describe('length box focus and arming', () => {
  const input = () => screen.getByTestId('wall-length-input');
  const keyOnBody = (key: string, init: KeyboardEventInit = {}) =>
    fireEvent.keyDown(document.body, { key, ...init });

  /** Mirrors PlanView: the tool decides whether a mousedown may move focus. */
  function mountPlan() {
    return render(
      <svg
        data-testid="plan-harness"
        onMouseDown={(e) => {
          if (wallTool.keepsFocus?.({ button: e.button })) e.preventDefault();
        }}
      >
        <Overlay />
      </svg>,
    );
  }

  it('keeps the box focused after the first click, a second click and a mousedown', () => {
    mountPlan();
    act(() => wallTool.move(pointer(3000, 3000)));
    act(() => wallTool.down(pointer(3000, 3000)));
    expect(input()).toHaveFocus();
    act(() => wallTool.move(pointer(4100, 3000)));
    act(() => wallTool.down(pointer(4100, 3000)));
    expect(input()).toHaveFocus();
    expect(fireEvent.mouseDown(screen.getByTestId('plan-harness'))).toBe(false);
    expect(input()).toHaveFocus();
  });

  it('lets a mousedown through when no chain is active and the box is not armed', () => {
    mountPlan();
    act(() => wallTool.move(pointer(2000, 1030)));
    expect(fireEvent.mouseDown(screen.getByTestId('plan-harness'))).toBe(true);
    expect(fireEvent.mouseDown(screen.getByTestId('plan-harness'), { button: 2 })).toBe(true);
  });

  it('does not focus the box when only hovering a wall', () => {
    mount();
    act(() => wallTool.move(pointer(2000, 1030)));
    expect(input()).toBeInTheDocument();
    expect(input()).not.toHaveFocus();
  });

  it('arms the box with a digit typed while hovering a wall, without toggling a helper', () => {
    installShortcuts();
    const guides = useUiStore.getState().helpers.alignGuides;
    mount();
    act(() => wallTool.move(pointer(2000, 1030)));
    keyOnBody('3');
    expect(useWallTool.getState().typed).toBe('3');
    expect(input()).toHaveFocus();
    expect(input()).toHaveValue('3');
    expect(useUiStore.getState().helpers.alignGuides).toBe(guides);
  });

  it('does not arm the box away from a wall', () => {
    installShortcuts();
    const guides = useUiStore.getState().helpers.alignGuides;
    mount();
    act(() => wallTool.move(pointer(3000, 3000)));
    keyOnBody('3');
    expect(useWallTool.getState().typed).toBe('');
    expect(useUiStore.getState().helpers.alignGuides).toBe(!guides);
    useUiStore.getState().setHelper('alignGuides', guides);
  });

  it('still switches tool with V while hovering a wall', () => {
    installShortcuts();
    useUiStore.getState().setTool('wall');
    mount();
    act(() => wallTool.move(pointer(2000, 1030)));
    keyOnBody('v');
    expect(useUiStore.getState().tool).toBe('select');
    expect(useWallTool.getState().typed).toBe('');
  });

  it('still undoes with Ctrl+Z while hovering a wall', () => {
    installShortcuts();
    mount();
    const walls = () => Object.keys(useProjectStore.getState().project.walls).length;
    const before = walls();
    act(() => wallTool.move(pointer(2000, 1030)));
    keyOnBody('z', { ctrlKey: true });
    expect(walls()).toBe(before - 1);
  });

  it('clears typed text when the hover ends', () => {
    installShortcuts();
    mount();
    act(() => wallTool.move(pointer(2000, 1030)));
    keyOnBody('4');
    expect(useWallTool.getState().typed).toBe('4');
    act(() => wallTool.move(pointer(3000, 3000)));
    expect(useWallTool.getState()).toMatchObject({ typed: '', error: '', armed: false });
    expect(screen.queryByTestId('wall-length-input')).toBeNull();
  });
});

describe('stale snap after the walls change', () => {
  it('refreshes the snap on undo and ignores a typed distance for a vanished wall', () => {
    mount();
    act(() => wallTool.move(pointer(2000, 1030)));
    expect(useWallTool.getState().snap?.kind).toBe('wall');
    // The top wall was drawn first, so it takes two undos to remove it.
    act(() => {
      useProjectStore.getState().undo();
      useProjectStore.getState().undo();
    });
    expect(useWallTool.getState().snap?.kind).not.toBe('wall');
    expect(screen.queryByTestId('wall-snap-marker')).toBeNull();
  });

  it('shows no wrong error when the wall is deleted and a distance is typed', () => {
    mount();
    act(() => wallTool.move(pointer(2000, 1030)));
    const wallId = useWallTool.getState().snap!.targetId!;
    act(() => void deleteWalls([wallId]));
    act(() => {
      useWallTool.getState().set({ typed: '120' });
      commitTypedLength();
    });
    expect(useWallTool.getState().error).toBe('');
    expect(screen.queryByText('That distance is outside the wall')).toBeNull();
    expect(useWallTool.getState().snap?.kind).not.toBe('wall');
  });

  it('refreshes before committing even when the store changed without a subscription tick', () => {
    mount();
    act(() => wallTool.move(pointer(2000, 1030)));
    const stale = useWallTool.getState().snap!;
    act(() => useWallTool.getState().set({ snap: stale, typed: '120' }));
    act(() => void deleteWalls([stale.targetId!]));
    act(() => {
      useWallTool.setState({ snap: stale, typed: '120' });
      commitTypedLength();
    });
    expect(useWallTool.getState().error).toBe('');
  });
});

describe('typed number while a chain is active', () => {
  /** The chain runs along the top wall's line: start at (2000,1000), pointer further right on the wall. */
  function startChainOnWall() {
    mount();
    act(() => wallTool.move(pointer(2000, 1000)));
    act(() => wallTool.down(pointer(2000, 1000)));
    act(() => wallTool.move(pointer(2600, 1000)));
    expect(useWallTool.getState().snap?.kind).toBe('wall');
    expect(useWallTool.getState().snap?.alongWall).toBe(true);
  }
  const nodePositions = () =>
    Object.values(useProjectStore.getState().project.nodes).map((n) => n.pos);

  it('Enter places an axis (inner-face) length even over a wall', () => {
    startChainOnWall();
    const box = screen.getByTestId('wall-length-input');
    fireEvent.change(box, { target: { value: '120' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    // 1200 inner + 100 thickness from the start.
    expect(nodePositions()).toContainEqual({ x: 3300, y: 1000 });
  });

  it('Shift+Enter places the distance from the corner on the wall', () => {
    startChainOnWall();
    const box = screen.getByTestId('wall-length-input');
    fireEvent.change(box, { target: { value: '120' } });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    // 1200 from the inner face of the left wall (1000 + 50 + 1200 + ... see pointAtWallDistance).
    expect(nodePositions()).toContainEqual({ x: 2250, y: 1000 });
  });

  it('Enter without a chain keeps the distance-from-corner meaning', () => {
    mount();
    act(() => wallTool.move(pointer(2000, 1030)));
    const box = screen.getByTestId('wall-length-input');
    fireEvent.change(box, { target: { value: '120' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(useWallTool.getState().start).toEqual({ x: 2250, y: 1000 });
  });

  it('moves the preview endpoint to the typed length and labels it', () => {
    const { container } = render(
      <svg>
        <Overlay />
      </svg>,
    );
    act(() => wallTool.move(pointer(3000, 3000)));
    act(() => wallTool.down(pointer(3000, 3000)));
    act(() => wallTool.move(pointer(4100, 3000)));
    fireEvent.change(screen.getByTestId('wall-length-input'), { target: { value: '200' } });
    const line = container.querySelector('line.wall-preview')!;
    expect(Number(line.getAttribute('x2'))).toBe(5100);
    expect(screen.getByTestId('wall-snap-label')).toHaveTextContent('200 cm');
  });

  it('hints at Shift+Enter when the chain runs over a wall', () => {
    startChainOnWall();
    fireEvent.change(screen.getByTestId('wall-length-input'), { target: { value: '120' } });
    expect(screen.getByTestId('wall-snap-label')).toHaveTextContent(
      'Shift+Enter: 120 cm from corner',
    );
  });
});
