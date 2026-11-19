import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { ALL_HELPERS_OFF, DEFAULT_HELPERS } from '@rp/geometry';
import { installShortcuts } from '../app/shortcuts';
import { Toolbar } from '../app/Toolbar';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { addPreset } from './actions';
import { PartsTree } from './PartsTree';

beforeEach(() => {
  useProjectStore.getState().loadProject(createEmptyProject('Test'));
  useUiStore.getState().clearSelection();
  useUiStore.setState({ helpers: DEFAULT_HELPERS });
});

describe('PartsTree', () => {
  it('lists parts with their sizes and selects one on click', async () => {
    drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
    drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
    drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
    drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
    const id = addPreset('cabinet', 2000, 1800)!;
    const obj = useProjectStore.getState().project.objects[id]!;

    render(<PartsTree objectId={id} partIds={obj.partIds} />);
    expect(screen.getAllByRole('button')).toHaveLength(obj.partIds.length);
    expect(screen.getByTestId('part-size-Leg front-left')).toHaveTextContent('5 cm × 5 cm × 10 cm');

    fireEvent.click(screen.getByTestId('part-row-Leg front-left'));
    const sel = useUiStore.getState().selection;
    expect(sel).toMatchObject({ kind: 'object', ids: [id] });
    const parts = useProjectStore.getState().project.parts;
    expect(parts[sel.partId!]!.name).toBe('Leg front-left');
    expect(await screen.findByRole('button', { pressed: true })).toHaveTextContent(
      'Leg front-left',
    );
  });
});

describe('Toolbar length mode', () => {
  it('offers Room face and Centre line, defaults to the room face and stores the choice', () => {
    render(
      <Toolbar
        onProjects={() => undefined}
        onLibrary={() => undefined}
        onMaterials={() => undefined}
      />,
    );
    const select = screen.getByLabelText('Lengths');
    expect(select).toHaveValue('inner');
    expect([...select.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      'Room face',
      'Centre line',
    ]);
    expect(select).toHaveAccessibleDescription(/room face measures a wall/i);
    fireEvent.change(select, { target: { value: 'centre' } });
    expect(useUiStore.getState().lengthMode).toBe('centre');
    expect(select).toHaveValue('centre');
    expect(localStorage.getItem('rp.lengthMode')).toBe('centre');
    fireEvent.change(select, { target: { value: 'inner' } });
    expect(useUiStore.getState().lengthMode).toBe('inner');
  });
});

describe('Toolbar placement helpers', () => {
  const renderBar = () =>
    render(
      <Toolbar
        onProjects={() => undefined}
        onLibrary={() => undefined}
        onMaterials={() => undefined}
      />,
    );

  const openSnap = () => fireEvent.pointerEnter(screen.getByRole('button', { name: /^Snap/ }));
  const NAMES = ['surfaceSnap', 'edgeSnap', 'alignGuides', 'gridSnap', 'clearance', 'collision'];

  it('has no All on or All off buttons and keeps the helpers in a Snap menu', () => {
    renderBar();
    expect(screen.queryByTestId('helpers-on')).toBeNull();
    expect(screen.queryByTestId('helpers-off')).toBeNull();
    expect(screen.queryByTestId('helper-edgeSnap')).toBeNull();
    openSnap();
    for (const n of NAMES) expect(screen.getByTestId(`helper-${n}`)).toBeChecked();
    expect(screen.getByTestId('helper-gridStep')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Snap options' })).toBeVisible();
  });

  it('shows how many helpers are on in the button', () => {
    renderBar();
    const button = () => screen.getByRole('button', { name: /^Snap/ });
    expect(button()).toHaveTextContent('Snap (6/6)');
    act(() => useUiStore.setState({ helpers: ALL_HELPERS_OFF }));
    expect(button()).toHaveTextContent('Snap (0/6)');
    act(() => useUiStore.getState().setHelper('edgeSnap', true));
    expect(button()).toHaveTextContent('Snap (1/6)');
  });

  it('keeps the digit shortcuts working with a menu checkbox focused', () => {
    const stop = installShortcuts();
    renderBar();
    openSnap();
    const box = screen.getByTestId('helper-edgeSnap');
    box.focus();
    fireEvent.keyDown(box, { key: '3' });
    expect(useUiStore.getState().helpers.alignGuides).toBe(false);
    expect(screen.getByRole('button', { name: /^Snap/ })).toHaveTextContent('Snap (5/6)');
    fireEvent.keyDown(box, { key: 'w' });
    expect(useUiStore.getState().tool).toBe('wall');
    // a select in the menu still owns its keys
    const select = screen.getByTestId('helper-gridStep');
    fireEvent.keyDown(select, { key: '4' });
    expect(useUiStore.getState().helpers.gridSnap).toBe(true);
    stop();
  });

  it('toggles one helper and persists it', () => {
    renderBar();
    openSnap();
    fireEvent.click(screen.getByTestId('helper-edgeSnap'));
    expect(useUiStore.getState().helpers.edgeSnap).toBe(false);
    expect(useUiStore.getState().helpers.surfaceSnap).toBe(true);
    expect(JSON.parse(localStorage.getItem('rp.helpers')!)).toMatchObject({ edgeSnap: false });
  });

  it('starts the opening tool from the Door and Window menus, with the chosen kind', () => {
    renderBar();
    expect(screen.queryByTestId('opening-type')).toBeNull();
    expect(screen.queryByTestId('tool-opening')).toBeNull();
    const door = screen.getByTestId('door-menu');
    const win = screen.getByTestId('window-menu');
    expect(door).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(door);
    expect(within(screen.getByTestId('door-panel')).getAllByTestId(/^opening-kind-/)).toHaveLength(
      3,
    );
    expect(screen.queryByTestId('opening-kind-fixedWindow')).toBeNull();
    fireEvent.click(screen.getByTestId('opening-kind-doubleDoor'));
    expect(useUiStore.getState().tool).toBe('opening');
    expect(useUiStore.getState().openingKind).toBe('doubleDoor');
    expect(door).toHaveAttribute('aria-pressed', 'true');
    expect(door).toHaveClass('active');
    expect(win).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('door-panel')).not.toBeVisible();
    fireEvent.click(win);
    expect(
      within(screen.getByTestId('window-panel')).getAllByTestId(/^opening-kind-/),
    ).toHaveLength(3);
    fireEvent.click(screen.getByTestId('opening-kind-slidingWindow'));
    expect(useUiStore.getState().openingKind).toBe('slidingWindow');
    expect(win).toHaveAttribute('aria-pressed', 'true');
    expect(door).toHaveAttribute('aria-pressed', 'false');
    act(() => useUiStore.getState().setTool('wall'));
    expect(win).toHaveAttribute('aria-pressed', 'false');
  });

  it('holds every object action in one Object menu that closes after a choice', () => {
    const onLibrary = vi.fn();
    render(
      <Toolbar onProjects={() => undefined} onLibrary={onLibrary} onMaterials={() => undefined} />,
    );
    expect(screen.queryByTestId('add-box')).toBeNull();
    fireEvent.click(screen.getByTestId('object-menu'));
    const names = within(screen.getByTestId('object-menu-panel'))
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(names).toEqual([
      'Box',
      'Cylinder',
      'L-shape',
      'Panel',
      'Wedge',
      'Cabinet',
      'Shelf',
      'Import GLB',
      'Library',
    ]);
    fireEvent.click(screen.getByTestId('open-library'));
    expect(onLibrary).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('object-menu-panel')).not.toBeVisible();
  });

  it('clicks the hidden file input for Import GLB', () => {
    renderBar();
    const click = vi.spyOn(screen.getByTestId('import-glb-input'), 'click');
    fireEvent.click(screen.getByTestId('object-menu'));
    fireEvent.click(screen.getByTestId('import-glb'));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('refuses to add an object before a room exists', () => {
    renderBar();
    fireEvent.click(screen.getByTestId('object-menu'));
    fireEvent.click(screen.getByTestId('add-box'));
    expect(Object.keys(useProjectStore.getState().project.objects)).toHaveLength(0);
    expect(useUiStore.getState().message).toMatch(/room/i);
  });

  it('does not toggle a helper when its hint is clicked', () => {
    renderBar();
    openSnap();
    fireEvent.click(screen.getByTestId('hint-helper-edge-snap'));
    expect(screen.getByTestId('helper-edgeSnap')).toBeChecked();
    expect(useUiStore.getState().helpers.edgeSnap).toBe(true);
  });
});
