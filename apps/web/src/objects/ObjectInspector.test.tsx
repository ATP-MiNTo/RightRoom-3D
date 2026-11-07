import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { addPreset, partsOf } from './actions';
import { ObjectInspector } from './ObjectInspector';
import { lArms } from './partBox';

const store = () => useProjectStore.getState();

function lPart() {
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
  const id = addPreset('lshape', 2000, 1800)!;
  const part = partsOf(store().project, id)[0]!;
  useUiStore.getState().select('object', [id], part.id);
  render(<ObjectInspector id={id} />);
  return part.id;
}

const shapeOf = (partId: string) => {
  const s = store().project.parts[partId]!.shape;
  if (s.kind !== 'lshape') throw new Error('not an L');
  return s;
};

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.getState().clearSelection();
  useUiStore.getState().setMessage('');
});

describe('L-shape part inspector', () => {
  it('shows both arm fields with the preset thicknesses', () => {
    lPart();
    expect(screen.getByTestId('part-arm-vertical')).toHaveValue('60');
    expect(screen.getByTestId('part-arm-horizontal')).toHaveValue('60');
  });

  it('writes the cut when an arm is typed, and keeps the other arm', () => {
    const id = lPart();
    const input = screen.getByTestId('part-arm-vertical');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '30' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(shapeOf(id).cut).toEqual({ x: 900, y: 600 });
    expect(lArms(shapeOf(id))).toEqual({ vertical: 300, horizontal: 600 });

    const h = screen.getByTestId('part-arm-horizontal');
    fireEvent.focus(h);
    fireEvent.change(h, { target: { value: '20' } });
    fireEvent.keyDown(h, { key: 'Enter' });
    expect(shapeOf(id).cut).toEqual({ x: 900, y: 1000 });
  });

  it('rejects an arm as thick as the shape or thinner than 1 mm', () => {
    const id = lPart();
    const before = store().history.cursor;
    for (const text of ['120', '0', '200']) {
      const input = screen.getByTestId('part-arm-vertical');
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: text } });
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(shapeOf(id).cut).toEqual({ x: 600, y: 600 });
      expect(useUiStore.getState().message).toMatch(/vertical arm width must be at least 1 mm/);
      useUiStore.getState().setMessage('');
    }
    expect(store().history.cursor).toBe(before);
  });
});
