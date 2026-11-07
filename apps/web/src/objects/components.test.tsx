import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { Toolbar } from '../app/Toolbar';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { addPreset } from './actions';
import { PartsTree } from './PartsTree';

beforeEach(() => {
  useProjectStore.getState().loadProject(createEmptyProject('Test'));
  useUiStore.getState().clearSelection();
  useUiStore.getState().setAllHelpers(true);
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

describe('Toolbar placement helpers', () => {
  const renderBar = () =>
    render(<Toolbar onProjects={() => undefined} onLibrary={() => undefined} />);

  it('turns every helper off and on again', () => {
    renderBar();
    const names = ['surfaceSnap', 'edgeSnap', 'alignGuides', 'gridSnap', 'clearance', 'collision'];
    for (const n of names) expect(screen.getByTestId(`helper-${n}`)).toBeChecked();
    fireEvent.click(screen.getByTestId('helpers-off'));
    for (const n of names) expect(screen.getByTestId(`helper-${n}`)).not.toBeChecked();
    fireEvent.click(screen.getByTestId('helpers-on'));
    for (const n of names) expect(screen.getByTestId(`helper-${n}`)).toBeChecked();
  });

  it('toggles one helper and persists it', () => {
    renderBar();
    fireEvent.click(screen.getByTestId('helper-edgeSnap'));
    expect(useUiStore.getState().helpers.edgeSnap).toBe(false);
    expect(useUiStore.getState().helpers.surfaceSnap).toBe(true);
    expect(JSON.parse(localStorage.getItem('rp.helpers')!)).toMatchObject({ edgeSnap: false });
  });

  it('switches tools and shows the opening type only for the door tool', () => {
    renderBar();
    expect(screen.queryByTestId('opening-type')).toBeNull();
    fireEvent.click(screen.getByTestId('tool-opening'));
    expect(screen.getByTestId('tool-opening')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('opening-type')).toBeInTheDocument();
  });

  it('refuses to add an object before a room exists', () => {
    renderBar();
    fireEvent.click(screen.getByTestId('add-box'));
    expect(Object.keys(useProjectStore.getState().project.objects)).toHaveLength(0);
    expect(useUiStore.getState().message).toMatch(/room/i);
  });

  it('does not toggle a helper when its hint is clicked', () => {
    renderBar();
    fireEvent.click(screen.getByTestId('hint-helper-edge-snap'));
    expect(screen.getByTestId('helper-edgeSnap')).toBeChecked();
    expect(useUiStore.getState().helpers.edgeSnap).toBe(true);
  });
});
