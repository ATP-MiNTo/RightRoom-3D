import { beforeEach, describe, expect, it } from 'vitest';
import { MAKER_MAX_SHAPES } from '@rp/schema';
import { MAKER_HISTORY_LIMIT, makerDirty, useMaker } from './makerStore';

const st = () => useMaker.getState();
const ids = () => st().shapes.map((s) => s.id);

beforeEach(() => st().load([], null, ''));

describe('makerStore', () => {
  it('adds shapes on the floor at the origin and selects the new one', () => {
    const a = st().addShape('box')!;
    const b = st().addShape('cylinder')!;
    expect(ids()).toEqual([a, b]);
    expect(st().selectedId).toBe(b);
    const box = st().shapes[0]!;
    expect(box.position).toEqual({ x: 0, y: 200, z: 0 });
    expect(st().shapes.map((s) => s.kind)).toEqual(['box', 'cylinder']);
  });

  it('edits a shape and ignores a no-op edit', () => {
    const a = st().addShape('box')!;
    st().updateShape(a, { position: { x: 100, y: 200, z: 0 } });
    expect(st().shapes[0]!.position.x).toBe(100);
    const depth = st().past.length;
    st().updateShape(a, { position: { x: 100, y: 200, z: 0 } });
    expect(st().past.length).toBe(depth);
    st().updateShape('nope', { color: '#000000' });
    expect(st().shapes).toHaveLength(1);
  });

  it('recolours a stock-coloured shape when it becomes a subtraction, and back', () => {
    const a = st().addShape('box')!;
    st().updateShape(a, { operation: 'subtract' });
    expect(st().shapes[0]!.color).toBe('#cc4444');
    st().updateShape(a, { operation: 'add' });
    expect(st().shapes[0]!.color).not.toBe('#cc4444');
    st().updateShape(a, { color: '#123456' });
    st().updateShape(a, { operation: 'subtract' });
    expect(st().shapes[0]!.color).toBe('#123456');
  });

  it('deletes, duplicates beside the original and reorders', () => {
    const a = st().addShape('box')!;
    const b = st().addShape('sphere')!;
    const c = st().duplicateShape(a)!;
    expect(ids()).toEqual([a, c, b]);
    expect(st().shapes[1]!.position.x).toBe(100);
    expect(st().selectedId).toBe(c);
    st().moveShape(c, 1);
    expect(ids()).toEqual([a, b, c]);
    st().moveShape(c, 1);
    st().moveShape(a, -1);
    expect(ids()).toEqual([a, b, c]);
    st().deleteShape(c);
    expect(ids()).toEqual([a, b]);
    expect(st().selectedId).toBeNull();
    st().deleteShape('nope');
    expect(ids()).toEqual([a, b]);
  });

  it('undoes and redoes, and a new edit drops the redo branch', () => {
    const a = st().addShape('box')!;
    const b = st().addShape('box')!;
    st().undo();
    expect(ids()).toEqual([a]);
    expect(st().selectedId).toBeNull();
    st().redo();
    expect(ids()).toEqual([a, b]);
    st().undo();
    st().addShape('sphere');
    expect(st().future).toHaveLength(0);
    st().redo();
    expect(st().shapes).toHaveLength(2);
    st().load([], null, '');
    st().undo();
    expect(st().shapes).toHaveLength(0);
  });

  it('merges a run of coalesced edits into one undo step', () => {
    const a = st().addShape('box')!;
    for (const color of ['#111111', '#222222', '#333333']) st().updateShape(a, { color }, 'color');
    expect(st().past).toHaveLength(2);
    st().undo();
    expect(st().shapes[0]!.color).not.toBe('#333333');
    expect(st().shapes[0]!.color).not.toBe('#111111');
    st().redo();
    st().select(null);
    st().updateShape(a, { color: '#444444' }, 'color');
    expect(st().past.length).toBe(3);
  });

  it('caps the shape count', () => {
    for (let i = 0; i < MAKER_MAX_SHAPES; i++) expect(st().addShape('box')).not.toBeNull();
    expect(st().addShape('box')).toBeNull();
    expect(st().duplicateShape(st().shapes[0]!.id)).toBeNull();
    expect(st().shapes).toHaveLength(MAKER_MAX_SHAPES);
  });

  it('caps undo at 200 snapshots', () => {
    const a = st().addShape('box')!;
    for (let i = 0; i < MAKER_HISTORY_LIMIT + 50; i++)
      st().updateShape(a, { position: { x: i + 1, y: 200, z: 0 } });
    expect(st().past).toHaveLength(MAKER_HISTORY_LIMIT);
    for (let i = 0; i < MAKER_HISTORY_LIMIT + 10; i++) st().undo();
    expect(st().past).toHaveLength(0);
    expect(st().shapes[0]!.position.x).toBe(50 + 0);
  });

  it('tracks unsaved changes against the loaded source', () => {
    st().addShape('box');
    st().markSaved();
    expect(makerDirty()).toBe(false);
    st().updateShape(st().shapes[0]!.id, { color: '#654321' });
    expect(makerDirty()).toBe(true);
    st().undo();
    expect(makerDirty()).toBe(false);
    st().load(st().shapes, 'item1', 'Stool');
    expect(st().itemId).toBe('item1');
    expect(st().itemName).toBe('Stool');
    expect(makerDirty()).toBe(false);
  });
});
