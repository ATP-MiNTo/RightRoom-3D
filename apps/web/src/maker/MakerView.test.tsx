import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibraryItem, MakerShape } from '@rp/schema';
import { newMakerShape } from '@rp/geometry';

vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children }: { children: ReactNode }) => <div data-testid="canvas">{children}</div>,
  useThree: (select: (s: unknown) => unknown) => select({ invalidate: vi.fn() }),
}));
vi.mock('@react-three/drei', () => ({ OrbitControls: () => null }));
vi.mock('./csg', () => ({
  solveShapes: vi.fn(() =>
    Promise.resolve({
      runs: [],
      bounds: { min: { x: 0, y: 0, z: 0 }, max: { x: 800, y: 400, z: 800 } },
    }),
  ),
}));
const save = vi.hoisted(() => vi.fn());
vi.mock('./saveMaker', () => ({ saveToLibrary: save }));

import { useAppView } from '../app/appViewStore';
import { handleKey } from '../app/shortcuts';
import { useLibrary } from '../objects/library/libraryStore';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import MakerView from './MakerView';
import { useMaker } from './makerStore';

const tid = (id: string) => screen.getByTestId(id);
const click = (id: string) => fireEvent.click(tid(id));
const type = (id: string, value: string) => {
  fireEvent.focus(tid(id));
  fireEvent.change(tid(id), { target: { value } });
  fireEvent.keyDown(tid(id), { key: 'Enter' });
};
const key = (k: string, init: KeyboardEventInit = {}) =>
  act(() => handleKey(new KeyboardEvent('keydown', { key: k, bubbles: true, ...init })));

const stool: LibraryItem = {
  id: 'item1',
  name: 'Stool',
  category: 'furniture',
  tags: [],
  createdAt: 'now',
  dims: { w: 400, d: 400, h: 400 },
  parts: [],
  maker: { version: 1, shapes: [newMakerShape('box', 'b1')] },
};

beforeEach(() => {
  useAppView.setState({ view: 'maker', itemId: null });
  useLibrary.setState({ items: [stool] });
  useUiStore.getState().setMessage('');
  save.mockReset();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('MakerView', () => {
  it('has the toolbar buttons and starts empty', () => {
    render(<MakerView />);
    for (const id of [
      'maker-add-box',
      'maker-add-cylinder',
      'maker-add-sphere',
      'maker-undo',
      'maker-redo',
      'maker-save',
      'maker-back',
    ])
      expect(tid(id)).toBeInTheDocument();
    expect(tid('maker-undo')).toBeDisabled();
    expect(screen.getByText('Add a box, cylinder or sphere to begin.')).toBeInTheDocument();
    expect(screen.getByText('Select a shape to edit it.')).toBeInTheDocument();
  });

  it('adds shapes to the list and shows the panel for the selected one', () => {
    render(<MakerView />);
    click('maker-add-box');
    click('maker-add-cylinder');
    click('maker-add-sphere');
    expect(tid('maker-shape-0')).toHaveTextContent('1. Box');
    expect(tid('maker-shape-1')).toHaveTextContent('2. Cylinder');
    expect(tid('maker-shape-2')).toHaveTextContent('3. Sphere');
    // sphere selected: one radius, no width
    expect(tid('maker-radius')).toHaveValue('20');
    expect(screen.queryByTestId('maker-w')).toBeNull();
    click('maker-shape-1');
    expect(tid('maker-radius')).toBeInTheDocument();
    expect(tid('maker-h')).toHaveValue('40');
    click('maker-shape-0');
    expect(tid('maker-w')).toHaveValue('40');
    expect(tid('maker-d')).toHaveValue('40');
  });

  it('edits size, position, rotation and colour through the fields', () => {
    render(<MakerView />);
    click('maker-add-box');
    type('maker-w', '800 mm');
    type('maker-px', '15');
    type('maker-ry', '45');
    fireEvent.change(tid('maker-color'), { target: { value: '#112233' } });
    const s = useMaker.getState().shapes[0] as Extract<MakerShape, { kind: 'box' }>;
    expect(s.size.x).toBe(800);
    expect(s.position.x).toBe(150);
    expect(s.rotation.y).toBe(45);
    expect(s.color).toBe('#112233');
    type('maker-w', '0');
    expect((useMaker.getState().shapes[0] as typeof s).size.x).toBe(1);
  });

  it('toggles subtract, reorders, duplicates and deletes', () => {
    render(<MakerView />);
    click('maker-add-box');
    click('maker-add-cylinder');
    click('maker-op-1');
    expect(tid('maker-op-1')).toHaveAttribute('aria-pressed', 'true');
    expect(useMaker.getState().shapes[1]!.operation).toBe('subtract');
    expect(tid('maker-up-0')).toBeDisabled();
    click('maker-up-1');
    expect(tid('maker-shape-0')).toHaveTextContent('Cylinder');
    click('maker-dup-0');
    expect(useMaker.getState().shapes).toHaveLength(3);
    click('maker-del-0');
    click('maker-del-0');
    expect(useMaker.getState().shapes.map((s) => s.kind)).toEqual(['box']);
  });

  it('undoes and redoes from the buttons and from Ctrl+Z / Ctrl+Y without touching the project', () => {
    const projectUndo = vi.spyOn(useProjectStore.getState(), 'undo');
    render(<MakerView />);
    click('maker-add-box');
    click('maker-add-sphere');
    click('maker-undo');
    expect(useMaker.getState().shapes).toHaveLength(1);
    click('maker-redo');
    expect(useMaker.getState().shapes).toHaveLength(2);
    key('z', { ctrlKey: true });
    expect(useMaker.getState().shapes).toHaveLength(1);
    key('y', { ctrlKey: true });
    expect(useMaker.getState().shapes).toHaveLength(2);
    key('z', { ctrlKey: true });
    key('z', { ctrlKey: true, shiftKey: true });
    expect(useMaker.getState().shapes).toHaveLength(2);
    expect(projectUndo).not.toHaveBeenCalled();
  });

  it('deletes the selected shape on Delete and ignores design shortcuts', () => {
    render(<MakerView />);
    click('maker-add-box');
    key('w');
    expect(useAppView.getState().view).toBe('maker');
    key('Delete');
    expect(useMaker.getState().shapes).toHaveLength(0);
  });

  it('disables the add buttons at 100 shapes', () => {
    render(<MakerView />);
    act(() => {
      for (let i = 0; i < 100; i++) useMaker.getState().addShape('box');
    });
    expect(tid('maker-add-box')).toBeDisabled();
    expect(tid('maker-dup-0')).toBeDisabled();
  });

  it('shows the size of the result', async () => {
    render(<MakerView />);
    click('maker-add-box');
    await waitFor(() =>
      expect(tid('maker-result')).toHaveTextContent('80 cm wide, 80 cm deep, 40 cm high'),
    );
  });

  it('goes back at once when nothing changed, and asks first when something did', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { unmount } = render(<MakerView />);
    click('maker-back');
    expect(confirm).not.toHaveBeenCalled();
    expect(useAppView.getState().view).toBe('design');
    unmount();

    useAppView.setState({ view: 'maker', itemId: null });
    render(<MakerView />);
    click('maker-add-box');
    click('maker-back');
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(useAppView.getState().view).toBe('maker');
    confirm.mockReturnValue(true);
    click('maker-back');
    await waitFor(() => expect(useAppView.getState().view).toBe('design'));
  });

  it('loads the source of the item being edited and offers its name when saving', async () => {
    useAppView.setState({ view: 'maker', itemId: 'item1' });
    save.mockResolvedValue({ ok: true, item: stool });
    render(<MakerView />);
    expect(tid('maker-shape-0')).toHaveTextContent('Box');
    expect(useMaker.getState().itemId).toBe('item1');
    click('maker-save');
    expect(tid('maker-name')).toHaveValue('Stool');
    fireEvent.change(tid('maker-name'), { target: { value: 'Tall stool' } });
    click('maker-save-confirm');
    await waitFor(() => expect(useAppView.getState().view).toBe('design'));
    expect(save).toHaveBeenCalledWith('Tall stool');
    expect(useUiStore.getState().message).toBe('Saved "Stool" to the library.');
  });

  it('keeps the maker open and says why when the save is refused', async () => {
    save.mockResolvedValue({ ok: false, error: 'Nothing is left after the subtractions.' });
    render(<MakerView />);
    click('maker-save');
    expect(tid('maker-status')).toHaveTextContent('Add a shape first.');
    click('maker-add-box');
    click('maker-save');
    fireEvent.change(tid('maker-name'), { target: { value: 'X' } });
    click('maker-save-confirm');
    await waitFor(() =>
      expect(tid('maker-status')).toHaveTextContent('Nothing is left after the subtractions.'),
    );
    expect(useAppView.getState().view).toBe('maker');
    expect(screen.queryByTestId('maker-name-dialog')).toBeNull();
  });
});
