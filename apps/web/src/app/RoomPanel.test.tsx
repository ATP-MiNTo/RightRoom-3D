import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { drawWall } from '../store/actions';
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
