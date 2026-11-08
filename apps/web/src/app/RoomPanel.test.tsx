import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { addCeilingRect, drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { PropertiesPanel } from './PropertiesPanel';

const store = () => useProjectStore.getState();
let roomId: string;

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ message: '' });
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
  roomId = Object.keys(store().project.rooms)[0]!;
  useUiStore.getState().select('room', [roomId]);
});

describe('RoomPanel', () => {
  it('shows the inner size and floor area, not the centre-line ones', () => {
    render(<PropertiesPanel />);
    expect(screen.getByTestId('room-width').textContent).toBe('400 cm');
    expect(screen.getByTestId('room-depth').textContent).toBe('350 cm');
    expect(screen.getByTestId('room-area').textContent).toBe('14.00 m²');
    expect(screen.getByText('From the walls')).toBeTruthy();
    expect(screen.getByTestId('hint-room-size')).toBeTruthy();
  });

  it('renames through the name field, trimmed', () => {
    render(<PropertiesPanel />);
    const input = screen.getByTestId<HTMLInputElement>('room-name');
    expect(input.value).toBe('Room 1');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '  Kitchen ' } });
    fireEvent.blur(input);
    expect(store().project.rooms[roomId]!.name).toBe('Kitchen');
  });

  it('keeps the old name when the field is cleared', () => {
    render(<PropertiesPanel />);
    const input = screen.getByTestId<HTMLInputElement>('room-name');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.blur(input);
    expect(store().project.rooms[roomId]!.name).toBe('Room 1');
  });

  it('mentions rooms in the empty-panel hint', () => {
    useUiStore.getState().clearSelection();
    render(<PropertiesPanel />);
    expect(screen.getByText(/Select a room, wall/)).toBeTruthy();
  });
});

describe('RoomPanel ceilings', () => {
  const heights = () =>
    Object.values(store().project.ceilings)
      .map((c) => (c.shape.kind === 'flat' ? c.shape.height : 0))
      .sort();

  it('shows the base height and changes it', () => {
    render(<PropertiesPanel />);
    const input = screen.getByTestId<HTMLInputElement>('room-ceiling-height');
    expect(input.value).toBe('270');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '250' } });
    fireEvent.blur(input);
    expect(heights()).toEqual([2500]);
  });

  it('keeps the sections list hidden until ticked, and unticking only hides it', () => {
    addCeilingRect({ x: 50, y: 50 }, { x: 1050, y: 1050 }, 2200);
    render(<PropertiesPanel />);
    expect(screen.queryByTestId('room-sections')).toBeNull();
    const before = store().project;
    fireEvent.click(screen.getByTestId('room-ceiling-sections'));
    expect(screen.getByTestId('room-sections')).toBeTruthy();
    expect(screen.getByTestId('room-section-1')).toBeTruthy();
    expect(screen.getByTestId('room-section-2')).toBeTruthy();
    fireEvent.click(screen.getByTestId('room-ceiling-sections'));
    expect(screen.queryByTestId('room-sections')).toBeNull();
    expect(store().project).toBe(before);
    expect(useUiStore.getState().ceilingSectionsOpen[roomId]).toBe(false);
  });

  const rowOf = (height: string): number =>
    [1, 2, 3, 4].find(
      (n) => screen.queryByTestId<HTMLInputElement>(`room-section-height-${n}`)?.value === height,
    )!;

  it('edits one section height from its row', () => {
    addCeilingRect({ x: 50, y: 50 }, { x: 1050, y: 1050 }, 2200);
    useUiStore.getState().setCeilingSectionsOpen(roomId, true);
    render(<PropertiesPanel />);
    const one = screen.getByTestId<HTMLInputElement>(`room-section-height-${rowOf('220')}`);
    fireEvent.focus(one);
    fireEvent.change(one, { target: { value: '230' } });
    fireEvent.blur(one);
    expect(heights()).toEqual([2300, 2700]);
  });

  it('selects the section when its row is clicked', () => {
    addCeilingRect({ x: 50, y: 50 }, { x: 1050, y: 1050 }, 2200);
    useUiStore.getState().setCeilingSectionsOpen(roomId, true);
    render(<PropertiesPanel />);
    fireEvent.click(screen.getByTestId(`room-section-select-${rowOf('220')}`));
    const sel = useUiStore.getState().selection;
    expect(sel.kind).toBe('ceiling');
    const c = store().project.ceilings[sel.ids[0]!]!;
    expect(c.shape).toEqual({ kind: 'flat', height: 2200 });
  });

  it('lists a sloped section without a height field', () => {
    const id = Object.keys(store().project.ceilings)[0]!;
    store().commit('slope', (d) => {
      d.ceilings[id]!.shape = {
        kind: 'plane',
        points: [
          { x: 0, y: 0, z: 2400 },
          { x: 1000, y: 0, z: 2400 },
          { x: 0, y: 1000, z: 2700 },
        ],
      } as never;
    });
    useUiStore.getState().setCeilingSectionsOpen(roomId, true);
    render(<PropertiesPanel />);
    expect(screen.getByText('Sloped (not editable yet)')).toBeTruthy();
    expect(screen.queryByTestId('room-section-height-1')).toBeNull();
  });

  it('Draw on plan switches to the ceiling tool with the room as scope', () => {
    useUiStore.getState().setCeilingSectionsOpen(roomId, true);
    render(<PropertiesPanel />);
    fireEvent.click(screen.getByTestId('room-draw-on-plan'));
    expect(useUiStore.getState().tool).toBe('ceiling');
    expect(useUiStore.getState().ceilingScope).toBe(roomId);
    useUiStore.getState().setTool('select');
    expect(useUiStore.getState().ceilingScope).toBeNull();
  });
});
