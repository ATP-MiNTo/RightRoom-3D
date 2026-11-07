import { beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { addPreset, groupObjects, partsOf, setLean } from './actions';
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

describe('swivel, tilt, pivot and elevation', () => {
  function cabinet() {
    drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
    drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
    drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
    drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
    const id = addPreset('cabinet', 2000, 1800)!;
    useUiStore.getState().select('object', [id]);
    render(<ObjectInspector id={id} />);
    return id;
  }
  const type = (testId: string, text: string) => {
    const input = screen.getByTestId(testId);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: text } });
    fireEvent.keyDown(input, { key: 'Enter' });
  };
  const rotation = (id: string) => store().project.objects[id]!.rotation;

  it('shows the three angles and the elevation, with the old rotation field gone', () => {
    cabinet();
    for (const t of ['object-swivel', 'object-tilt', 'object-pivot', 'object-elevation'])
      expect(screen.getByTestId(t)).toBeInTheDocument();
    expect(screen.queryByTestId('object-rotation')).toBeNull();
    expect(screen.getByTestId('rotate-left')).toBeInTheDocument();
  });

  it('writes swivel to rotation.y, tilt to rotation.x and pivot to rotation.z', () => {
    const id = cabinet();
    type('object-swivel', '90');
    type('object-tilt', '-15');
    type('object-pivot', '30');
    expect(rotation(id)).toEqual({ x: -15, y: 90, z: 30 });
    expect(screen.getByTestId('object-tilt')).toHaveValue('-15');
  });

  it('rejects a tilt beyond 90 degrees with a message and no commit', () => {
    const id = cabinet();
    const before = store().history.cursor;
    type('object-tilt', '120');
    expect(rotation(id).x).toBe(0);
    expect(useUiStore.getState().message).toMatch(/Tilt must be between/);
    expect(store().history.cursor).toBe(before);
  });

  it('types the elevation as a length', () => {
    const id = cabinet();
    type('object-elevation', '45');
    expect(store().project.objects[id]!.position.y).toBe(450);
  });

  it('warns when the lean puts part of the object below the floor, and rests it on the floor', () => {
    const id = cabinet();
    expect(screen.queryByTestId('object-below-floor')).toBeNull();
    act(() => void setLean(id, 'x', 30));
    expect(screen.getByTestId('object-below-floor')).toHaveTextContent(
      'Part of this object is below the floor',
    );
    const before = store().history.cursor;
    fireEvent.click(screen.getByTestId('rest-on-floor'));
    expect(store().history.cursor).toBe(before + 1);
    expect(screen.queryByTestId('object-below-floor')).toBeNull();
    expect(store().project.objects[id]!.position.y).toBeGreaterThan(0);
  });

  it('gives a group elevation and swivel but no tilt or pivot', () => {
    cabinet();
    const a = addPreset('box', 1000, 1000)!;
    const b = addPreset('box', 3000, 1000)!;
    const g = groupObjects([a, b])!;
    cleanup();
    render(<ObjectInspector id={g} />);
    expect(screen.getByTestId('object-elevation')).toBeInTheDocument();
    expect(screen.getByTestId('object-swivel')).toBeInTheDocument();
    expect(screen.queryByTestId('object-tilt')).toBeNull();
    expect(screen.queryByTestId('object-pivot')).toBeNull();
    type('object-elevation', '20');
    expect(store().project.objects[a]!.position.y).toBe(200);
    expect(store().project.objects[b]!.position.y).toBe(200);
  });
});
