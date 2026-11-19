import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { shortcutsInstalled } from './shortcuts';
import { Shell } from './Shell';

const view = vi.hoisted(() => ({ props: [] as { redrawKey: string; editable?: boolean }[] }));

vi.mock('../viewport3d/Viewport', () => ({
  default: (p: { redrawKey: string; editable?: boolean }) => {
    view.props.push(p);
    return <div data-testid="mock-view" />;
  },
}));
vi.mock('../plan2d/PlanView', () => ({ cancelAllTools: () => false, PlanView: () => null }));
vi.mock('../maker/MakerView', () => ({ default: () => null }));

let phone = true;
beforeEach(() => {
  phone = true;
  view.props = [];
  localStorage.clear();
  useProjectStore.getState().loadProject(createEmptyProject('Attic'));
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    matches: query.includes('max-width: 767px') ? phone : false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('phone shell', () => {
  it('shows the 3D view with the sky controls, the theme, quality and the status line', async () => {
    render(<Shell />);
    await screen.findByTestId('mock-view');
    expect(screen.getByTestId('phone-name')).toHaveTextContent('Attic');
    expect(screen.getByTestId('sky-controls')).toBeInTheDocument();
    expect(screen.getByTestId('theme-select')).toBeInTheDocument();
    expect(screen.getByTestId('quality')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'View only on phones. Open on a larger screen to edit.',
    );
    expect(screen.getByTestId('app-version')).toHaveTextContent(
      `v${readFileSync(join(import.meta.dirname, '../../../../VERSION'), 'utf8').trim()}`,
    );
    fireEvent.click(screen.getByTestId('theme-dark'));
    expect(useUiStore.getState().themePref).toBe('dark');
    fireEvent.change(screen.getByTestId('quality'), { target: { value: '2' } });
    expect(useUiStore.getState().quality).toBe(2);
  });

  it('has no editing UI and no shortcuts, and the view cannot move anything', async () => {
    render(<Shell />);
    await screen.findByTestId('mock-view');
    for (const id of [
      'tool-select',
      'tool-wall',
      'open-projects',
      'undo',
      'lighting-menu',
      'door-swings-toggle',
      'panel',
      'module-plan',
      'move3d-hint',
    ]) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(shortcutsInstalled()).toBe(false);
    expect(view.props.at(-1)).toMatchObject({ editable: false });
  });

  it('shows the desktop shell when the phone query does not match', async () => {
    phone = false;
    render(<Shell />);
    await screen.findByTestId('mock-view');
    expect(screen.queryByTestId('phone-shell')).toBeNull();
    expect(screen.getByTestId('tool-wall')).toBeInTheDocument();
    expect(shortcutsInstalled()).toBe(true);
  });
});
