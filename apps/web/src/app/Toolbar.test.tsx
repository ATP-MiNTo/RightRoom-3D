import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { Toolbar } from './Toolbar';

const renderBar = () =>
  render(
    <Toolbar
      onProjects={() => undefined}
      onLibrary={() => undefined}
      onMaterials={() => undefined}
    />,
  );

/** The test ids of a row's buttons and selects, in reading order; hint icons left out. */
const ids = (row: Element) =>
  [...row.querySelectorAll('button:not(.info-hint), select')].map((e) =>
    e.getAttribute('data-testid'),
  );

const rows = () => screen.getByRole('toolbar').querySelectorAll(':scope > .toolbar-row');

beforeEach(() => {
  useProjectStore.getState().loadProject(createEmptyProject('Test'));
  useUiStore.getState().setTool('select');
  useUiStore.getState().setSkyFolded(false);
});

describe('toolbar rows', () => {
  it('puts project, history, export, layout and theme in the first row', () => {
    renderBar();
    expect(rows()).toHaveLength(2);
    expect(ids(rows()[0]!)).toEqual([
      'open-projects',
      'undo',
      'history-menu',
      'redo',
      'history-log',
      'export-menu',
      'layout-mode',
      'theme-light',
      'theme-auto',
      'theme-dark',
    ]);
  });

  it('puts the tools, adding, lighting and the plan settings in the second row', () => {
    renderBar();
    expect(ids(rows()[1]!)).toEqual([
      'tool-select',
      'tool-wall',
      'door-menu',
      'window-menu',
      'tool-column',
      'tool-beam',
      'tool-ceiling',
      'tool-measure',
      'object-menu',
      'open-materials',
      'lighting-menu',
      'grid-step',
      'length-mode',
      null, // the Snap menu button
      'rotation-step',
    ]);
  });

  it('keeps every name while the text may be hidden, with decorative icons', () => {
    renderBar();
    for (const name of ['Select', 'Wall', 'Door', 'Window', 'Object', 'Materials', 'Lighting']) {
      const button = screen.getByRole('button', { name });
      for (const svg of button.querySelectorAll('svg'))
        expect(svg).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('marks itself while it shows optional controls', () => {
    renderBar();
    const bar = screen.getByRole('toolbar');
    expect(bar).not.toHaveAttribute('data-extra');
    act(() => useUiStore.getState().setTool('ceiling'));
    expect(bar).toHaveAttribute('data-extra');
    expect(within(rows()[1] as HTMLElement).getByTestId('ceiling-tool-height')).toBeVisible();
    act(() => useUiStore.getState().setSkyFolded(true));
    expect(bar).toHaveAttribute('data-extra');
  });
});
