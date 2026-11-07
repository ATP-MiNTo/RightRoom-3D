import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject, type Id, type SceneObject } from '@rp/schema';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { addPreset, groupObjects, updateObject } from './actions';
import { buildItemRows, ItemsPanel, WINDOW_THRESHOLD } from './ItemsPanel';

const store = () => useProjectStore.getState();
const ui = () => useUiStore.getState();
const selection = () => ui().selection;

function room() {
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
}

const rename = (id: Id, name: string) => updateObject(id, { name });
const row = (id: Id) => screen.getByTestId(`item-${id}`);
const names = () =>
  screen.getAllByRole('treeitem').map((r) => r.querySelector('.item-name')!.textContent);

/** Three objects named Alpha, Bravo and Charlie, in an order unlike their names. */
function three() {
  room();
  const c = addPreset('box', 1000, 1000)!;
  const a = addPreset('cabinet', 2000, 1000)!;
  const b = addPreset('column', 3000, 1000)!;
  rename(c, 'Charlie');
  rename(a, 'Alpha');
  rename(b, 'Bravo');
  return { a, b, c };
}

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ message: '', armedObject: null });
  ui().clearSelection();
});

afterEach(cleanup);

describe('buildItemRows', () => {
  it('lists top-level objects by name, with natural number order, and members only under their group', () => {
    room();
    const ids = ['Shelf 10', 'Shelf 9', 'Shelf 2'].map((n, i) => {
      const id = addPreset('box', 800 + i * 900, 1000)!;
      rename(id, n);
      return id;
    });
    const g = groupObjects([ids[0]!, ids[1]!])!;
    rename(g, 'A group');
    const p = store().project;
    expect(buildItemRows(p.objects, p.rooms, new Set()).map((r) => r.name)).toEqual([
      'A group',
      'Shelf 2',
    ]);
    const open = buildItemRows(p.objects, p.rooms, new Set([g]));
    expect(open.map((r) => [r.name, r.depth])).toEqual([
      ['A group', 0],
      ['Shelf 9', 1],
      ['Shelf 10', 1],
      ['Shelf 2', 0],
    ]);
    expect(open[0]).toMatchObject({ isGroup: true, expanded: true, kind: 'Group' });
  });

  it('carries the room name, kind, and hidden and locked flags', () => {
    room();
    const id = addPreset('column', 2000, 1000)!;
    updateObject(id, { hidden: true, locked: true });
    const p = store().project;
    const [r] = buildItemRows(p.objects, p.rooms, new Set());
    expect(r).toMatchObject({
      kind: 'Column',
      room: Object.values(p.rooms)[0]!.name,
      hidden: true,
      locked: true,
    });
  });

  it('leaves the room blank for an object outside every room', () => {
    room();
    const id = addPreset('box', 9000, 9000)!;
    const p = store().project;
    expect(p.objects[id]!.roomId).toBeUndefined();
    expect(buildItemRows(p.objects, p.rooms, new Set())[0]!.room).toBe('');
  });
});

describe('ItemsPanel', () => {
  it('shows one row per object by name with its kind and room, and flags hidden and locked', () => {
    const { a, b } = three();
    updateObject(a, { hidden: true });
    updateObject(b, { locked: true });
    render(<ItemsPanel />);
    expect(names()).toEqual(['Alpha', 'Bravo', 'Charlie']);
    const roomName = Object.values(store().project.rooms)[0]!.name;
    expect(within(row(a)).getByText('Furniture')).toBeInTheDocument();
    expect(within(row(a)).getByText(roomName)).toBeInTheDocument();
    expect(screen.getByTestId(`item-hidden-${a}`)).toBeInTheDocument();
    expect(screen.getByTestId(`item-locked-${b}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`item-locked-${a}`)).toBeNull();
  });

  it('says so when there are no objects', () => {
    render(<ItemsPanel />);
    expect(screen.getByText(/No objects yet/)).toBeInTheDocument();
  });

  it('selects an object on click and replaces the earlier selection', () => {
    const { a, b } = three();
    render(<ItemsPanel />);
    fireEvent.click(row(a));
    expect(selection()).toMatchObject({ kind: 'object', ids: [a], partId: null });
    expect(row(a)).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(row(b));
    expect(selection().ids).toEqual([b]);
    expect(row(a)).toHaveAttribute('aria-selected', 'false');
  });

  it('follows a selection made elsewhere', () => {
    const { a, c } = three();
    render(<ItemsPanel />);
    act(() => ui().select('object', [a, c]));
    expect(row(a)).toHaveAttribute('aria-selected', 'true');
    expect(row(c)).toHaveAttribute('aria-selected', 'true');
  });

  it('toggles an object with Ctrl or Cmd', () => {
    const { a, b, c } = three();
    render(<ItemsPanel />);
    fireEvent.click(row(a));
    fireEvent.click(row(c), { ctrlKey: true });
    expect(selection().ids).toEqual([a, c]);
    fireEvent.click(row(b), { metaKey: true });
    expect(selection().ids).toEqual([a, c, b]);
    fireEvent.click(row(a), { ctrlKey: true });
    expect(selection().ids).toEqual([c, b]);
  });

  it('selects the range over the visible order from the last plain click, in one update', () => {
    const { a, b, c } = three();
    render(<ItemsPanel />);
    const seen: string[][] = [];
    const stop = useUiStore.subscribe((s, prev) => {
      if (s.selection !== prev.selection) seen.push([...s.selection.ids]);
    });
    fireEvent.click(row(a));
    fireEvent.click(row(c), { shiftKey: true });
    stop();
    expect(seen).toEqual([[a], [a, b, c]]);
    // the anchor stays at the plain click: shrinking and reversing the range
    fireEvent.click(row(b), { shiftKey: true });
    expect(selection().ids).toEqual([a, b]);
    fireEvent.click(row(c));
    fireEvent.click(row(a), { shiftKey: true });
    expect(selection().ids).toEqual([a, b, c]);
  });

  it('keeps the anchor through a Ctrl-click, and treats Shift without an anchor as a plain click', () => {
    const { a, b, c } = three();
    render(<ItemsPanel />);
    fireEvent.click(row(b), { shiftKey: true });
    expect(selection().ids).toEqual([b]);
    fireEvent.click(row(a));
    fireEvent.click(row(c), { ctrlKey: true });
    fireEvent.click(row(b), { shiftKey: true });
    expect(selection().ids).toEqual([a, b]);
  });

  it('expands a group to its members, selects a member on its own, and collapses', () => {
    room();
    const x = addPreset('box', 1000, 1000)!;
    const y = addPreset('box', 2000, 1000)!;
    const z = addPreset('box', 3000, 1000)!;
    rename(x, 'Xray');
    rename(y, 'Yankee');
    rename(z, 'Zulu');
    const g = groupObjects([x, y])!;
    rename(g, 'Pair');
    render(<ItemsPanel />);
    expect(names()).toEqual(['Pair', 'Zulu']);
    expect(screen.queryByTestId(`item-${x}`)).toBeNull();

    const toggle = screen.getByTestId(`item-toggle-${g}`);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(selection().ids).toEqual([]);
    expect(names()).toEqual(['Pair', 'Xray', 'Yankee', 'Zulu']);
    expect(row(g)).toHaveAttribute('aria-expanded', 'true');
    expect(row(x)).toHaveAttribute('aria-level', '2');

    // a member is selected by itself, not through its group
    fireEvent.click(row(x));
    expect(selection().ids).toEqual([x]);
    // the range runs over the flattened order, members included
    fireEvent.click(row(g), { shiftKey: true });
    expect(selection().ids).toEqual([g, x]);
    fireEvent.click(row(z), { shiftKey: true });
    expect(selection().ids).toEqual([x, y, z]);

    fireEvent.click(screen.getByTestId(`item-toggle-${g}`));
    expect(names()).toEqual(['Pair', 'Zulu']);
  });

  it('moves between rows with the arrow keys and selects with Enter, opening groups with Right', () => {
    const { a, b, c } = three();
    const g = groupObjects([a, b])!;
    rename(g, 'Aaa group');
    render(<ItemsPanel />);
    const first = row(g);
    // only one row takes Tab
    expect(screen.getAllByRole('treeitem').filter((r) => r.tabIndex === 0)).toHaveLength(1);
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(names()).toEqual(['Aaa group', 'Alpha', 'Bravo', 'Charlie']);
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(row(a)).toHaveFocus();
    fireEvent.keyDown(row(a), { key: 'Enter' });
    expect(selection().ids).toEqual([a]);
    fireEvent.keyDown(row(a), { key: 'ArrowDown' });
    expect(row(b)).toHaveFocus();
    fireEvent.keyDown(row(b), { key: 'ArrowLeft' });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'ArrowLeft' });
    expect(names()).toEqual(['Aaa group', 'Charlie']);
    fireEvent.keyDown(first, { key: 'End' });
    expect(row(c)).toHaveFocus();
    fireEvent.keyDown(first, { key: 'Home' });
    expect(first).toHaveFocus();
  });
});

describe('a long list', () => {
  function many(n: number) {
    store().commit('Many objects', (d) => {
      for (let i = 0; i < n; i++) {
        const id = `item${String(i).padStart(4, '0')}`;
        d.objects[id] = {
          id,
          name: `Thing ${String(i).padStart(4, '0')}`,
          kind: 'furniture',
          position: { x: i, y: 0, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          partIds: [],
          includeInPlanExport: true,
          locked: false,
          hidden: false,
        } satisfies SceneObject;
      }
    });
  }

  it('draws every row up to the window threshold', () => {
    many(WINDOW_THRESHOLD);
    render(<ItemsPanel />);
    expect(screen.getAllByRole('treeitem')).toHaveLength(WINDOW_THRESHOLD);
  });

  it('draws only the rows in view above it, and follows the scroll position', () => {
    many(500);
    render(<ItemsPanel />);
    const shown = screen.getAllByRole('treeitem');
    expect(shown.length).toBeLessThan(40);
    expect(names()[0]).toBe('Thing 0000');
    const tree = screen.getByTestId('items-tree');
    fireEvent.scroll(tree, { target: { scrollTop: 28 * 300 } });
    const after = names();
    expect(after).toContain('Thing 0300');
    expect(after).not.toContain('Thing 0000');
    expect(after.length).toBeLessThan(40);
    // a row far down still selects, and the range runs over the whole list
    fireEvent.click(screen.getByTestId('item-item0300'));
    expect(selection().ids).toEqual(['item0300']);
    fireEvent.scroll(tree, { target: { scrollTop: 0 } });
    fireEvent.click(screen.getByTestId('item-item0002'), { shiftKey: true });
    expect(selection().ids).toHaveLength(299);
  });
});
