import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { drawWall, renameRoom } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { PropertiesPanel } from './PropertiesPanel';

const store = () => useProjectStore.getState();

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ message: '' });
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
  renameRoom(Object.keys(store().project.rooms)[0]!, 'Kitchen');
});

const selectTopWall = () => {
  const top = Object.values(store().project.walls).find((w) => {
    const a = store().project.nodes[w.startNodeId]!.pos;
    const b = store().project.nodes[w.endNodeId]!.pos;
    return a.y === 0 && b.y === 0;
  })!;
  useUiStore.setState({ selection: { kind: 'wall', ids: [top.id], partId: null } });
  return top;
};

describe('WallPanel grow picker', () => {
  it('lists Automatic first, then unique labels, defaulting to Automatic', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    const select = screen.getByTestId<HTMLSelectElement>('wall-grow');
    const labels = [...select.options].map((o) => o.textContent);
    expect(labels).toEqual(['Automatic (Outside)', 'Both sides', 'Outside', 'Kitchen side']);
    expect(new Set(labels).size).toBe(labels.length);
    expect(select.value).toBe('auto');
  });

  it('stores the chosen side, and Automatic removes it again', () => {
    const top = selectTopWall();
    render(<PropertiesPanel />);
    fireEvent.change(screen.getByTestId('wall-grow'), { target: { value: 'both' } });
    expect(store().project.walls[top.id]!.grow).toBe('both');
    expect(screen.getByTestId<HTMLSelectElement>('wall-grow').value).toBe('both');
    fireEvent.change(screen.getByTestId('wall-grow'), { target: { value: 'auto' } });
    expect('grow' in store().project.walls[top.id]!).toBe(false);
    expect(screen.getByTestId<HTMLSelectElement>('wall-grow').value).toBe('auto');
  });
});
