import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { addPreset } from '../objects/actions';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { PropertiesPanel } from './PropertiesPanel';
import { handleKey, installShortcuts } from './shortcuts';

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
    for (const key of ['wall-thickness', 'wall-offset', 'wall-skirting', 'wall-length']) {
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
    fireEvent.click(screen.getAllByTestId('hint-wall-skirting')[0]!);
    expect(box).toBeChecked();
  });

  it('leaves the selection and objects alone when keys are pressed on a focused icon', () => {
    const wall = selectTopWall();
    const object = addPreset('box', 2000, 1500)!;
    useUiStore.getState().select('object', [object]);
    const remove = installShortcuts();
    render(
      <>
        <PropertiesPanel />
        <button type="button" data-testid="outside" />
      </>,
    );
    const hint = screen.getByTestId('hint-object-width');
    hint.focus();
    for (const key of ['Escape', 'Delete', 'Backspace', 'r']) {
      fireEvent.keyDown(hint, { key });
    }
    remove();
    expect(useUiStore.getState().selection).toMatchObject({ kind: 'object', ids: [object] });
    expect(useProjectStore.getState().project.objects[object]).toBeDefined();
    expect(useProjectStore.getState().project.walls[wall]).toBeDefined();
  });

  it('ignores shortcut keys whose target is an icon', () => {
    selectTopWall();
    const object = addPreset('box', 2000, 1500)!;
    useUiStore.getState().select('object', [object]);
    render(<PropertiesPanel />);
    const event = new KeyboardEvent('keydown', { key: 'Delete', cancelable: true });
    Object.defineProperty(event, 'target', { value: screen.getByTestId('hint-object-width') });
    handleKey(event);
    expect(useProjectStore.getState().project.objects[object]).toBeDefined();
  });
});
