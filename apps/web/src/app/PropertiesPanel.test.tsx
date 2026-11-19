import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { addPreset } from '../objects/actions';
import { addOpening, drawWall, updateOpening } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { faceLabels } from '../store/wallRooms';
import { PropertiesPanel } from './PropertiesPanel';
import { installShortcuts } from './shortcuts';

function selectTopWall() {
  drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
  drawWall({ x: 4000, y: 0 }, { x: 4000, y: 3000 }, 100);
  drawWall({ x: 4000, y: 3000 }, { x: 0, y: 3000 }, 100);
  drawWall({ x: 0, y: 3000 }, { x: 0, y: 0 }, 100);
  const id = Object.keys(useProjectStore.getState().project.walls)[0]!;
  useUiStore.getState().select('wall', [id]);
  return id;
}

beforeEach(() => {
  useProjectStore.getState().loadProject(createEmptyProject('Test'));
  useUiStore.getState().clearSelection();
});

describe('wall face headings', () => {
  it('uses the room and Outside labels for a wall on a room edge', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    const groups = screen
      .getAllByRole('group')
      .map((g) => g.querySelector('legend span')?.textContent);
    expect(groups).toContain('Outside');
    expect(groups.some((t) => t && /side$/.test(t) && t !== 'Outside')).toBe(true);
  });

  it('names the faces of a free-standing horizontal wall Top side and Bottom side', () => {
    drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
    const id = Object.keys(useProjectStore.getState().project.walls)[0]!;
    useUiStore.getState().select('wall', [id]);
    render(<PropertiesPanel />);
    expect(screen.getByRole('group', { name: 'Top side' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Bottom side' })).toBeInTheDocument();
    const grow = screen.getByTestId('wall-grow');
    expect(within(grow).getByRole('option', { name: 'Top side' })).toBeInTheDocument();
  });

  it('labels the swing options of a door by the same face names', () => {
    drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
    const wallId = Object.keys(useProjectStore.getState().project.walls)[0]!;
    const oid = addOpening(wallId, 2000, 'swingDoor', 'left')!;
    useUiStore.getState().select('opening', [oid]);
    render(<PropertiesPanel />);
    expect(screen.getByRole('option', { name: 'Towards Top side' })).toHaveValue('in');
    expect(screen.getByRole('option', { name: 'Towards Bottom side' })).toHaveValue('out');
  });
});

describe('trim sizes', () => {
  const wall = () => Object.values(useProjectStore.getState().project.walls)[0]!;
  const type = (testId: string, text: string) => {
    const input = screen.getByTestId(testId);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: text } });
    fireEvent.keyDown(input, { key: 'Enter' });
  };

  it('shows height and depth under a checked trim only', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    expect(screen.getByTestId('trim-left-skirting-height')).toHaveValue('8');
    expect(screen.getByTestId('trim-left-skirting-depth')).toHaveValue('1.5');
    expect(screen.queryByTestId('trim-left-crown-height')).toBeNull();
    fireEvent.click(screen.getByTestId('crown-left'));
    expect(screen.getByTestId('trim-left-crown-height')).toHaveValue('6');
    expect(screen.getByTestId('trim-left-crown-depth')).toHaveValue('2');
    fireEvent.click(screen.getByTestId('skirting-left'));
    expect(screen.queryByTestId('trim-left-skirting-height')).toBeNull();
  });

  it('commits a typed size once and shows it in the checkbox label', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    const before = useProjectStore.getState().history.cursor;
    type('trim-left-skirting-height', '12');
    expect(wall().faces.left.skirting).toEqual({ height: 120, depth: 15 });
    expect(useProjectStore.getState().history.cursor).toBe(before + 1);
    expect(screen.getByText('Skirting (12 cm)')).toBeInTheDocument();
  });

  it('refuses a size out of range with a message and no commit', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    const before = useProjectStore.getState().history.cursor;
    type('trim-left-skirting-depth', '9');
    expect(wall().faces.left.skirting).toEqual({ height: 80, depth: 15 });
    expect(useUiStore.getState().message).toMatch(/skirting depth must be from/);
    expect(useProjectStore.getState().history.cursor).toBe(before);
  });

  it('has a hint on each size field, one per side and trim', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    expect(screen.getByTestId('hint-wall-trim-height-left-skirting')).toBeInTheDocument();
    expect(screen.getByTestId('hint-wall-trim-depth-right-skirting')).toBeInTheDocument();
  });
});

describe('opening panel fields', () => {
  const FIELDS = [
    'opening-swing',
    'opening-hinge',
    'opening-active-leaf',
    'opening-leaf-split',
    'opening-panels',
    'opening-fixed-panel',
  ];
  const shown = (kind: Parameters<typeof addOpening>[2]) => {
    drawWall({ x: 0, y: 0 }, { x: 6000, y: 0 }, 100);
    const wallId = Object.keys(useProjectStore.getState().project.walls)[0]!;
    const oid = addOpening(wallId, 3000, kind, 'left')!;
    useUiStore.getState().select('opening', [oid]);
    render(<PropertiesPanel />);
    return FIELDS.filter((f) => screen.queryByTestId(f));
  };

  it('shows Opens and Hinge for a swing door', () => {
    expect(shown('swingDoor')).toEqual(['opening-swing', 'opening-hinge']);
  });
  it('shows Opens and Hinge for a casement window', () => {
    expect(shown('casementWindow')).toEqual(['opening-swing', 'opening-hinge']);
  });
  it('shows Opens, Active leaf and Leaf split for a double door', () => {
    expect(shown('doubleDoor')).toEqual([
      'opening-swing',
      'opening-active-leaf',
      'opening-leaf-split',
    ]);
  });
  it('shows Panels and Fixed panel for sliding doors and windows', () => {
    expect(shown('slidingDoor')).toEqual(['opening-panels', 'opening-fixed-panel']);
  });
  it('shows Panels and Fixed panel for a sliding window', () => {
    expect(shown('slidingWindow')).toEqual(['opening-panels', 'opening-fixed-panel']);
  });
  it('shows none of them for a fixed window', () => {
    expect(shown('fixedWindow')).toEqual([]);
  });

  it('edits the leaf split and panels, and gives each field a hint', () => {
    drawWall({ x: 0, y: 0 }, { x: 6000, y: 0 }, 100);
    const wallId = Object.keys(useProjectStore.getState().project.walls)[0]!;
    const oid = addOpening(wallId, 3000, 'doubleDoor', 'left')!;
    useUiStore.getState().select('opening', [oid]);
    render(<PropertiesPanel />);
    fireEvent.change(screen.getByTestId('opening-leaf-split'), { target: { value: '65' } });
    expect(useProjectStore.getState().project.openings[oid]!.leafSplit).toBe(65);
    fireEvent.change(screen.getByTestId('opening-active-leaf'), { target: { value: 'right' } });
    expect(useProjectStore.getState().project.openings[oid]!.activeLeaf).toBe('right');
    for (const f of ['opening-swing', 'opening-active-leaf', 'opening-leaf-split'])
      expect(screen.getByTestId(f)).toHaveAccessibleDescription(/\w+/);
  });
});

describe('opening opacity field', () => {
  const open = (kind: Parameters<typeof addOpening>[2]) => {
    drawWall({ x: 0, y: 0 }, { x: 6000, y: 0 }, 100);
    const wallId = Object.keys(useProjectStore.getState().project.walls)[0]!;
    const oid = addOpening(wallId, 3000, kind, 'left')!;
    useUiStore.getState().select('opening', [oid]);
    render(<PropertiesPanel />);
    return oid;
  };

  it('is shown for the three window kinds and not for doors', () => {
    for (const kind of ['fixedWindow', 'casementWindow', 'slidingWindow'] as const) {
      useProjectStore.getState().loadProject(createEmptyProject('Test'));
      open(kind);
      expect(screen.getByTestId('opening-opacity'), kind).toBeInTheDocument();
      cleanup();
    }
    for (const kind of ['swingDoor', 'doubleDoor', 'slidingDoor'] as const) {
      useProjectStore.getState().loadProject(createEmptyProject('Test'));
      open(kind);
      expect(screen.queryByTestId('opening-opacity'), kind).toBeNull();
      cleanup();
    }
  });

  it('starts at 0%, commits one edit on release, and has a hint', () => {
    const oid = open('fixedWindow');
    const slider = screen.getByTestId('opening-opacity');
    expect(slider).toHaveValue('0');
    expect(screen.getByTestId('opening-opacity-value')).toHaveTextContent('0%');
    expect(slider).toHaveAccessibleDescription(/\w+/);
    const seq = useProjectStore.getState().history.lastSeq;
    // moves while dragging are previews only: nothing is committed until the release
    fireEvent.input(slider, { target: { value: '40' } });
    expect(useProjectStore.getState().project.openings[oid]).not.toHaveProperty('opacity');
    expect(useProjectStore.getState().history.lastSeq).toBe(seq);
    fireEvent.change(slider, { target: { value: '40' } });
    expect(useProjectStore.getState().project.openings[oid]!.opacity).toBe(40);
    expect(useProjectStore.getState().history.lastSeq).toBe(seq + 1);
  });

  it('shows the stored opacity, and a return to 0 deletes the field', () => {
    drawWall({ x: 0, y: 0 }, { x: 6000, y: 0 }, 100);
    const wallId = Object.keys(useProjectStore.getState().project.walls)[0]!;
    const oid = addOpening(wallId, 3000, 'slidingWindow', 'left')!;
    updateOpening(oid, { opacity: 65 });
    useUiStore.getState().select('opening', [oid]);
    render(<PropertiesPanel />);
    expect(screen.getByTestId('opening-opacity')).toHaveValue('65');
    expect(screen.getByTestId('opening-opacity-value')).toHaveTextContent('65%');
    fireEvent.change(screen.getByTestId('opening-opacity'), { target: { value: '0' } });
    expect('opacity' in useProjectStore.getState().project.openings[oid]!).toBe(false);
  });
});

describe('opening delete button', () => {
  it('is a red Delete button that removes the opening', () => {
    drawWall({ x: 0, y: 0 }, { x: 6000, y: 0 }, 100);
    const wallId = Object.keys(useProjectStore.getState().project.walls)[0]!;
    const oid = addOpening(wallId, 3000, 'swingDoor', 'left')!;
    useUiStore.getState().select('opening', [oid]);
    render(<PropertiesPanel />);
    const button = screen.getByTestId('opening-delete');
    expect(button).toHaveTextContent(/^Delete$/);
    expect(button).toHaveClass('danger-button');
    expect(screen.queryByText('Delete opening')).toBeNull();
    fireEvent.click(button);
    expect(useProjectStore.getState().project.openings[oid]).toBeUndefined();
  });
});

describe('opening gap fields', () => {
  const setup = (width = 6000) => {
    drawWall({ x: 0, y: 0 }, { x: width, y: 0 }, 100);
    drawWall({ x: width, y: 0 }, { x: width, y: 3000 }, 100);
    drawWall({ x: width, y: 3000 }, { x: 0, y: 3000 }, 100);
    drawWall({ x: 0, y: 3000 }, { x: 0, y: 0 }, 100);
    const wallId = Object.keys(useProjectStore.getState().project.walls)[0]!;
    const oid = addOpening(wallId, 3000, 'swingDoor', 'left')!;
    useUiStore.getState().select('opening', [oid]);
    render(<PropertiesPanel />);
    return oid;
  };
  const type = (testId: string, text: string) => {
    const input = screen.getByTestId(testId);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: text } });
    fireEvent.keyDown(input, { key: 'Enter' });
  };

  it('replaces the offset field with a gap on each side, named by direction', () => {
    setup();
    expect(screen.queryByTestId('opening-offset')).toBeNull();
    // offset 2550, width 900, between faces at 50 and 5950
    expect(screen.getByTestId('opening-gap-start')).toHaveValue('250');
    expect(screen.getByTestId('opening-gap-end')).toHaveValue('250');
    expect(screen.getByLabelText('Left gap')).toBe(screen.getByTestId('opening-gap-start'));
    expect(screen.getByLabelText('Right gap')).toBe(screen.getByTestId('opening-gap-end'));
  });

  it('names the gaps Top and Bottom on a wall that runs down the plan', () => {
    drawWall({ x: 0, y: 0 }, { x: 0, y: 6000 }, 100);
    const wallId = Object.keys(useProjectStore.getState().project.walls)[0]!;
    const oid = addOpening(wallId, 3000, 'swingDoor', 'left')!;
    useUiStore.getState().select('opening', [oid]);
    render(<PropertiesPanel />);
    expect(screen.getByLabelText('Top gap')).toBe(screen.getByTestId('opening-gap-start'));
    expect(screen.getByLabelText('Bottom gap')).toBe(screen.getByTestId('opening-gap-end'));
  });

  it('moves the opening, keeping its width, in one history entry', () => {
    const oid = setup();
    const seq = useProjectStore.getState().history.lastSeq;
    type('opening-gap-start', '10');
    const o = useProjectStore.getState().project.openings[oid]!;
    expect(o.offset).toBe(150);
    expect(o.width).toBe(900);
    expect(useProjectStore.getState().history.lastSeq).toBe(seq + 1);
    expect(screen.getByTestId('opening-gap-end')).toHaveValue('490');
  });

  it('rejects a gap that would push the opening past the other face', () => {
    const oid = setup();
    const before = useProjectStore.getState().project.openings[oid]!.offset;
    type('opening-gap-end', '1000');
    expect(useProjectStore.getState().project.openings[oid]!.offset).toBe(before);
    expect(useUiStore.getState().message).toMatch(/push the opening past/);
  });
});

describe('PropertiesPanel hints', () => {
  it('shows hint icons next to the wall fields', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    for (const key of ['wall-thickness', 'wall-offset', 'wall-skirting-left', 'wall-length-0']) {
      expect(screen.getAllByTestId(`hint-${key}`).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByRole('button', { name: 'About length' }).length).toBeGreaterThan(0);
  });

  it('keeps the wall fields labelled and editable', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    expect(screen.getByLabelText('Thickness')).toHaveValue('10');
    expect(screen.getByLabelText('Thickness')).toHaveAccessibleDescription(
      /how thick the wall is/i,
    );
  });

  it('does not toggle the skirting checkbox when its hint is clicked', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    const box = screen.getByTestId('skirting-left');
    expect(box).toBeChecked();
    fireEvent.click(screen.getByTestId('hint-wall-skirting-left'));
    expect(box).toBeChecked();
  });

  it('lets Delete and r act from a focused icon, while Escape only closes the hint', () => {
    const wall = selectTopWall();
    const object = addPreset('box', 2000, 1500)!;
    useUiStore.getState().select('object', [object]);
    const remove = installShortcuts();
    render(<PropertiesPanel />);
    const hint = screen.getByTestId('hint-object-width');
    fireEvent.focus(hint);
    expect(hint).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(hint, { key: 'Escape', bubbles: true });
    expect(hint).toHaveAttribute('aria-expanded', 'false');
    expect(useUiStore.getState().selection).toMatchObject({ kind: 'object', ids: [object] });
    const before = useProjectStore.getState().project.objects[object]!.rotation;
    fireEvent.keyDown(hint, { key: 'r' });
    expect(useProjectStore.getState().project.objects[object]!.rotation).not.toBe(before);
    fireEvent.keyDown(hint, { key: 'Delete' });
    remove();
    expect(useProjectStore.getState().project.objects[object]).toBeUndefined();
    expect(useProjectStore.getState().project.walls[wall]).toBeDefined();
  });

  it('gives each wall hint a unique test id on a wall between two rooms', () => {
    const sq = [
      [0, 0, 8000, 0],
      [8000, 0, 8000, 3000],
      [8000, 3000, 0, 3000],
      [0, 3000, 0, 0],
      [4000, 0, 4000, 3000],
    ] as const;
    for (const [ax, ay, bx, by] of sq) drawWall({ x: ax, y: ay }, { x: bx, y: by }, 100);
    const p = useProjectStore.getState().project;
    const at = (id: string) => p.nodes[id]!.pos.x;
    const divider = Object.values(p.walls).find(
      (w) => at(w.startNodeId) === 4000 && at(w.endNodeId) === 4000,
    )!;
    useUiStore.getState().select('wall', [divider.id]);
    render(<PropertiesPanel />);
    const ids = [...document.querySelectorAll('[data-testid^="hint-"]')].map((e) =>
      e.getAttribute('data-testid'),
    );
    expect(ids).toContain('hint-wall-length-0');
    expect(ids).toContain('hint-wall-length-1');
    expect(ids).toContain('hint-wall-skirting-left');
    expect(ids).toContain('hint-wall-crown-right');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('names each face group by its title and describes its checkboxes', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    const { derived, project } = useProjectStore.getState();
    const id = useUiStore.getState().selection.ids[0]!;
    const labels = faceLabels(project, derived, id);
    expect(screen.getByRole('group', { name: labels.left })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: labels.right })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Left face' })).toBeNull();
    for (const box of screen.getAllByLabelText(/Skirting/)) {
      expect(box).toHaveAccessibleDescription(/baseboard/i);
    }
  });
});

describe('wall length in centre-line mode', () => {
  const type = (text: string) => {
    const input = screen.getByTestId('wall-length-0');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: text } });
    fireEvent.keyDown(input, { key: 'Enter' });
  };
  const nodes = () => Object.values(useProjectStore.getState().project.nodes).map((n) => n.pos);

  beforeEach(() => useUiStore.getState().setLengthMode('centre'));
  afterEach(() => useUiStore.getState().setLengthMode('inner'));

  it('shows one field with the centre-line length', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    expect(screen.getByLabelText('Length (centre line)')).toHaveValue('400');
    expect(screen.queryByTestId('wall-length-1')).toBeNull();
    expect(screen.queryByText(/inner face/)).toBeNull();
  });

  it('moves the far end so the centre line is exact, in one change', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    const before = useProjectStore.getState().history.cursor;
    type('450');
    expect(nodes()).toContainEqual({ x: 4500, y: 0 });
    expect(nodes()).toContainEqual({ x: 4500, y: 3000 });
    expect(screen.getByLabelText('Length (centre line)')).toHaveValue('450');
    expect(useProjectStore.getState().history.cursor).toBe(before + 1);
  });

  it('works for a wall that does not enclose a room', () => {
    drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
    const id = Object.keys(useProjectStore.getState().project.walls)[0]!;
    useUiStore.getState().select('wall', [id]);
    render(<PropertiesPanel />);
    type('300');
    expect(nodes()).toContainEqual({ x: 3000, y: 0 });
  });

  it('refuses a length that would leave the wall too short', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    type('0.5');
    expect(nodes()).toContainEqual({ x: 4000, y: 0 });
    expect(useUiStore.getState().message).toMatch(/shorter than/);
  });

  it('goes back to one inner-face field per room in room face mode', () => {
    useUiStore.getState().setLengthMode('inner');
    selectTopWall();
    render(<PropertiesPanel />);
    expect(screen.queryByLabelText('Length (centre line)')).toBeNull();
    expect(screen.getByTestId('wall-length-0')).toHaveValue('390');
  });
});
