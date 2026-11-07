import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { addPreset } from '../objects/actions';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { PropertiesPanel } from './PropertiesPanel';
import { installShortcuts } from './shortcuts';

function selectTopWall() {
  drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
  drawWall({ x: 4000, y: 0 }, { x: 4000, y: 3000 }, 100);
  drawWall({ x: 4000, y: 3000 }, { x: 0, y: 3000 }, 100);
  drawWall({ x: 0, y: 3000 }, { x: 0, y: 0 }, 100);
  const id = Object.keys(useProjectStore.getState().project.walls)[0]!;
  useUiStore.getState().select('wall', [id]);
  return id;
}

beforeEach(() => {
  useProjectStore.getState().loadProject(createEmptyProject('Test'));
  useUiStore.getState().clearSelection();
});

describe('PropertiesPanel hints', () => {
  it('shows hint icons next to the wall fields', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    for (const key of ['wall-thickness', 'wall-offset', 'wall-skirting-left', 'wall-length-0']) {
      expect(screen.getAllByTestId(`hint-${key}`).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByRole('button', { name: 'About length' }).length).toBeGreaterThan(0);
  });

  it('keeps the wall fields labelled and editable', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    expect(screen.getByLabelText('Thickness')).toHaveValue('10');
    expect(screen.getByLabelText('Thickness')).toHaveAccessibleDescription(
      /how thick the wall is/i,
    );
  });

  it('does not toggle the skirting checkbox when its hint is clicked', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    const box = screen.getByTestId('skirting-left');
    expect(box).toBeChecked();
    fireEvent.click(screen.getByTestId('hint-wall-skirting-left'));
    expect(box).toBeChecked();
  });

  it('lets Delete and r act from a focused icon, while Escape only closes the hint', () => {
    const wall = selectTopWall();
    const object = addPreset('box', 2000, 1500)!;
    useUiStore.getState().select('object', [object]);
    const remove = installShortcuts();
    render(<PropertiesPanel />);
    const hint = screen.getByTestId('hint-object-width');
    fireEvent.focus(hint);
    expect(hint).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(hint, { key: 'Escape', bubbles: true });
    expect(hint).toHaveAttribute('aria-expanded', 'false');
    expect(useUiStore.getState().selection).toMatchObject({ kind: 'object', ids: [object] });
    const before = useProjectStore.getState().project.objects[object]!.rotation;
    fireEvent.keyDown(hint, { key: 'r' });
    expect(useProjectStore.getState().project.objects[object]!.rotation).not.toBe(before);
    fireEvent.keyDown(hint, { key: 'Delete' });
    remove();
    expect(useProjectStore.getState().project.objects[object]).toBeUndefined();
    expect(useProjectStore.getState().project.walls[wall]).toBeDefined();
  });

  it('gives each wall hint a unique test id on a wall between two rooms', () => {
    const sq = [
      [0, 0, 8000, 0],
      [8000, 0, 8000, 3000],
      [8000, 3000, 0, 3000],
      [0, 3000, 0, 0],
      [4000, 0, 4000, 3000],
    ] as const;
    for (const [ax, ay, bx, by] of sq) drawWall({ x: ax, y: ay }, { x: bx, y: by }, 100);
    const p = useProjectStore.getState().project;
    const at = (id: string) => p.nodes[id]!.pos.x;
    const divider = Object.values(p.walls).find(
      (w) => at(w.startNodeId) === 4000 && at(w.endNodeId) === 4000,
    )!;
    useUiStore.getState().select('wall', [divider.id]);
    render(<PropertiesPanel />);
    const ids = [...document.querySelectorAll('[data-testid^="hint-"]')].map((e) =>
      e.getAttribute('data-testid'),
    );
    expect(ids).toContain('hint-wall-length-0');
    expect(ids).toContain('hint-wall-length-1');
    expect(ids).toContain('hint-wall-skirting-left');
    expect(ids).toContain('hint-wall-crown-right');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('names each face group by its title and describes its checkboxes', () => {
    selectTopWall();
    render(<PropertiesPanel />);
    expect(screen.getByRole('group', { name: 'Left face' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Right face' })).toBeInTheDocument();
    for (const box of screen.getAllByLabelText(/Skirting/)) {
      expect(box).toHaveAccessibleDescription(/baseboard/i);
    }
  });
});
