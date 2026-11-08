import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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

describe('typed lengths when the chain closes a room', () => {
  type Dir = 'right' | 'down' | 'left' | 'up';
  const DIRS: Record<Dir, [number, number]> = {
    right: [1, 0],
    down: [0, 1],
    left: [-1, 0],
    up: [0, -1],
  };
  const START: [number, number] = [1000, 1000];
  /** The user's notch, clockwise: 450, 350, 60, 103, 60, 235, 450, then the left wall by clicking. */
  const NOTCH: { dir: Dir; cm: number }[] = [
    { dir: 'right', cm: 450 },
    { dir: 'down', cm: 350 },
    { dir: 'left', cm: 60 },
    { dir: 'down', cm: 103 },
    { dir: 'right', cm: 60 },
    { dir: 'down', cm: 235 },
    { dir: 'left', cm: 450 },
  ];
  const mirror = (steps: { dir: Dir; cm: number }[]): { dir: Dir; cm: number }[] =>
    steps.map((s) => ({ ...s, dir: s.dir === 'down' ? 'up' : s.dir === 'up' ? 'down' : s.dir }));

  const project = () => useProjectStore.getState().project;
  const wallsInOrder = () => Object.values(project().walls);
  const labels = () => useProjectStore.getState().history.entries.map((e) => e.label);
  const input = () => screen.getByTestId('wall-length-input');
  const roomSide = (wallId: string): number | null => {
    const room = Object.values(useProjectStore.getState().derived.rooms)[0];
    const e = room?.edges.find((x) => x.wallId === wallId);
    return e ? Math.round(Math.hypot(e.to.x - e.from.x, e.to.y - e.from.y)) : null;
  };
  const innerLengths = () => wallsInOrder().map((w) => roomSide(w.id));
  const posOf = (nodeId: string) => project().nodes[nodeId]!.pos;

  /** Clicks the start, then types each length towards its direction, the way a person would. */
  function typeChain(steps: { dir: Dir; cm: number }[]): void {
    act(() => wallTool.down(pointer(...START)));
    let [x, y] = START;
    for (const s of steps) {
      const [dx, dy] = DIRS[s.dir];
      act(() => wallTool.move(pointer(x + dx * 600, y + dy * 600)));
      fireEvent.change(input(), { target: { value: String(s.cm) } });
      fireEvent.keyDown(input(), { key: 'Enter' });
      const len = s.cm * 10 + 100;
      x += dx * len;
      y += dy * len;
    }
  }
  const closeByClicking = () => {
    act(() => wallTool.move(pointer(...START)));
    act(() => wallTool.down(pointer(...START)));
  };

  beforeEach(() => {
    useProjectStore.getState().loadProject(createEmptyProject('Test'));
    useUiStore.getState().setMessage('');
    wallTool.cancel();
    mount();
  });

  it.each([
    ['clockwise', NOTCH],
    ['counter-clockwise', mirror(NOTCH)],
  ])('keeps every typed length of the notch exact (%s)', (_name, steps) => {
    typeChain(steps);
    closeByClicking();
    expect(wallsInOrder()).toHaveLength(8);
    expect(innerLengths()).toEqual([4500, 3500, 600, 1030, 600, 2350, 4500, 6880]);
    // The lower right wall lines up with the upper one.
    const [, right, , , , lowerRight] = wallsInOrder();
    expect(posOf(lowerRight!.startNodeId).x).toBe(posOf(right!.startNodeId).x);
    // Every wall was placed right, so closing it needs no fit.
    expect(labels()).not.toContain('Fit typed lengths');
    expect(useUiStore.getState().message).toBe('');
  });

  it.each([
    ['clockwise', [390, 190, 200, 200, 190]],
    ['counter-clockwise', [390, 190, 200, 200, 190]],
  ])('closes an L typed with its true lengths and a clicked last wall (%s)', (name, cms) => {
    const dirs: Dir[] = ['right', 'down', 'left', 'down', 'left'];
    const steps = dirs.map((dir, i) => ({ dir, cm: cms[i]! }));
    const oriented = name === 'clockwise' ? steps : mirror(steps);
    typeChain(oriented);
    // The closing wall is clicked in.
    expect(wallsInOrder()).toHaveLength(5);
    closeByClicking();
    expect(wallsInOrder()).toHaveLength(6);
    expect(innerLengths()).toEqual([3900, 1900, 2000, 2000, 1900, 3900]);
    expect(labels()).not.toContain('Fit typed lengths');
  });

  it('closes an L by typing its last length too', () => {
    typeChain([
      { dir: 'right', cm: 390 },
      { dir: 'down', cm: 190 },
      { dir: 'left', cm: 200 },
      { dir: 'down', cm: 200 },
      { dir: 'left', cm: 190 },
      { dir: 'up', cm: 390 },
    ]);
    expect(useWallTool.getState().start).toBeNull();
    expect(innerLengths()).toEqual([3900, 1900, 2000, 2000, 1900, 3900]);
    expect(useUiStore.getState().message).toBe('');
  });

  it('draws the open notch exactly, and closing it is one commit that one undo removes', () => {
    typeChain(NOTCH);
    expect(wallsInOrder()).toHaveLength(7);
    expect(Object.keys(project().rooms)).toHaveLength(0);
    closeByClicking();
    expect(labels().slice(-1)).toEqual(['Draw wall']);
    expect(Object.keys(project().rooms)).toHaveLength(1);
    act(() => void useProjectStore.getState().undo());
    expect(wallsInOrder()).toHaveLength(7);
    expect(Object.keys(project().rooms)).toHaveLength(0);
    act(() => void useProjectStore.getState().redo());
    expect(innerLengths()).toEqual([4500, 3500, 600, 1030, 600, 2350, 4500, 6880]);
  });

  it('fits a loop whose corners were mispredicted, in the closing commit', () => {
    // Starting inside the notch makes the first turn a reflex one, so the winding is guessed wrong
    // until the later turns outvote it.
    typeChain([
      { dir: 'down', cm: 103 },
      { dir: 'right', cm: 60 },
      { dir: 'down', cm: 235 },
      { dir: 'left', cm: 450 },
      { dir: 'up', cm: 688 },
      { dir: 'right', cm: 450 },
      { dir: 'down', cm: 350 },
    ]);
    closeByClicking();
    expect(wallsInOrder()).toHaveLength(8);
    expect(innerLengths()).toEqual([1030, 600, 2350, 4500, 6880, 4500, 3500, 600]);
    expect(labels().slice(-1)).toEqual(['Fit typed lengths']);
    act(() => void useProjectStore.getState().undo());
    expect(wallsInOrder()).toHaveLength(7);
  });

  it('adds no commit for a rectangle, which was already exact', () => {
    typeChain([
      { dir: 'right', cm: 450 },
      { dir: 'down', cm: 350 },
      { dir: 'left', cm: 450 },
    ]);
    closeByClicking();
    expect(innerLengths()).toEqual([4500, 3500, 4500, 3500]);
    expect(labels()).not.toContain('Fit typed lengths');
  });

  it('closes by typing the last wall too', () => {
    typeChain([
      { dir: 'right', cm: 450 },
      { dir: 'down', cm: 350 },
      { dir: 'left', cm: 450 },
      { dir: 'up', cm: 350 },
    ]);
    expect(innerLengths()).toEqual([4500, 3500, 4500, 3500]);
    expect(useWallTool.getState().start).toBeNull();
  });

  it('refuses to close a loop whose typed lengths contradict each other', () => {
    // 390, 190, 190, 190, 190, 390: with a 390 top and a 190 bottom the real step is 200.
    typeChain([
      { dir: 'right', cm: 390 },
      { dir: 'down', cm: 190 },
      { dir: 'left', cm: 190 },
      { dir: 'down', cm: 190 },
      { dir: 'left', cm: 190 },
      { dir: 'up', cm: 390 },
    ]);
    expect(wallsInOrder()).toHaveLength(5);
    expect(Object.keys(project().rooms)).toHaveLength(0);
    expect(useUiStore.getState().message).toBe(
      'The typed lengths could not all be kept, so the walls stay as drawn',
    );
  });

  it('leaves an open chain alone', () => {
    typeChain(NOTCH);
    expect(labels()).not.toContain('Fit typed lengths');
    expect(wallsInOrder()).toHaveLength(7);
  });

  it('does not fit a chain that was only clicked', () => {
    act(() => wallTool.down(pointer(1000, 1000)));
    for (const [x, y] of [
      [5100, 1000],
      [5100, 4600],
      [1000, 4600],
      [1000, 1000],
    ] as const) {
      act(() => wallTool.move(pointer(x, y)));
      act(() => wallTool.down(pointer(x, y)));
    }
    expect(Object.keys(project().rooms)).toHaveLength(1);
    expect(labels()).not.toContain('Fit typed lengths');
  });

  it('forgets the chain when a new one starts', () => {
    typeChain(NOTCH.slice(0, 2));
    expect(useWallTool.getState().chain).toHaveLength(2);
    act(() => wallTool.down({ ...pointer(1000, 1000), button: 2 }));
    expect(useWallTool.getState().chain).toHaveLength(0);
    expect(useWallTool.getState().start).toBeNull();
  });

  describe('the live label', () => {
    const label = () => screen.getByTestId('wall-snap-label').textContent;

    it("keeps today's inner length while the winding is unknown", () => {
      act(() => wallTool.down(pointer(...START)));
      act(() => wallTool.move(pointer(2100, 1000)));
      expect(label()).toBe('100 cm');
      typeChain([]);
      // One wall in, nothing has turned yet: still centre minus a thickness.
      fireEvent.change(input(), { target: { value: '300' } });
      fireEvent.keyDown(input(), { key: 'Enter' });
      act(() => wallTool.move(pointer(4100, 2100)));
      expect(label()).toBe('100 cm');
    });

    it('shows a typed number as typed, even at a notch corner', () => {
      typeChain(NOTCH.slice(0, 4));
      act(() => wallTool.move(pointer(...START)));
      fireEvent.change(input(), { target: { value: '60' } });
      expect(label()).toBe('60 cm');
    });

    it.each([
      ['clockwise', NOTCH],
      ['counter-clockwise', mirror(NOTCH)],
    ])('adds the reflex corner it knows about to a pointer length (%s)', (_name, steps) => {
      // After right, down, left the next wall turns the other way: a reflex start corner.
      typeChain(steps.slice(0, 3));
      const start = useWallTool.getState().start!;
      const down = steps[3]!.dir === 'down' ? 1 : -1;
      act(() => wallTool.move(pointer(start.x, start.y + down * 1130)));
      // 1130 centre, a reflex start and a convex end assumed: 113 cm, not 103 cm.
      expect(label()).toBe('113 cm');
    });

    it.each([
      ['clockwise', NOTCH],
      ['counter-clockwise', mirror(NOTCH)],
    ])('keeps centre minus a thickness at a convex start corner (%s)', (_name, steps) => {
      typeChain(steps.slice(0, 2));
      const start = useWallTool.getState().start!;
      act(() => wallTool.move(pointer(start.x - 1000, start.y)));
      expect(label()).toBe('90 cm');
    });
  });
});

describe('typed lengths in centre-line mode', () => {
  const project = () => useProjectStore.getState().project;
  const input = () => screen.getByTestId('wall-length-input');
  const label = () => screen.getByTestId('wall-snap-label').textContent;
  const nodes = () => Object.values(project().nodes).map((n) => n.pos);

  beforeEach(() => {
    useProjectStore.getState().loadProject(createEmptyProject('Test'));
    useUiStore.getState().setLengthMode('centre');
    useUiStore.getState().setMessage('');
    wallTool.cancel();
    mount();
  });
  afterEach(() => useUiStore.getState().setLengthMode('inner'));

  it('places a typed length node to node, with no thickness added', () => {
    act(() => wallTool.down(pointer(1000, 1000)));
    act(() => wallTool.move(pointer(5000, 1000)));
    fireEvent.change(input(), { target: { value: '440' } });
    expect(label()).toBe('440 cm');
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(nodes()).toContainEqual({ x: 5400, y: 1000 });
  });

  it('draws a room of exact centre lengths and does not fit anything when it closes', () => {
    act(() => wallTool.down(pointer(1000, 1000)));
    const steps: [number, number, number][] = [
      [5000, 1000, 440],
      [5400, 5000, 350],
      [1000, 4500, 440],
    ];
    for (const [x, y, cm] of steps) {
      act(() => wallTool.move(pointer(x, y)));
      fireEvent.change(input(), { target: { value: String(cm) } });
      fireEvent.keyDown(input(), { key: 'Enter' });
    }
    act(() => wallTool.move(pointer(1000, 1000)));
    act(() => wallTool.down(pointer(1000, 1000)));
    expect(nodes()).toEqual([
      { x: 1000, y: 1000 },
      { x: 5400, y: 1000 },
      { x: 5400, y: 4500 },
      { x: 1000, y: 4500 },
    ]);
    expect(Object.keys(project().rooms)).toHaveLength(1);
    expect(useProjectStore.getState().history.entries.map((e) => e.label)).not.toContain(
      'Fit typed lengths',
    );
  });

  it('labels a pointer length by its centre line', () => {
    act(() => wallTool.down(pointer(3000, 3000)));
    act(() => wallTool.move(pointer(4100, 3000)));
    expect(label()).toBe('110 cm');
  });

  it('remembers which walls were typed room-side when the mode changes mid-chain', () => {
    useUiStore.getState().setLengthMode('inner');
    act(() => wallTool.down(pointer(1000, 1000)));
    act(() => wallTool.move(pointer(5000, 1000)));
    fireEvent.change(input(), { target: { value: '450' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    useUiStore.getState().setLengthMode('centre');
    act(() => wallTool.move(pointer(5500, 5000)));
    fireEvent.change(input(), { target: { value: '350' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(useWallTool.getState().chain.map((w) => w.typed)).toEqual([4500, null]);
    expect(nodes()).toContainEqual({ x: 5600, y: 4500 });
  });
});
