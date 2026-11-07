import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useUiStore } from '../store/uiStore';
import { DEFAULT_LAYOUT, type LayoutMode } from './layout';
import { useLayoutStore } from './layoutStore';
import { handleKey } from './shortcuts';
import { Shell } from './Shell';

const mounts = vi.hoisted(() => ({ plan: 0, planGone: 0, view: 0, viewGone: 0 }));

vi.mock('../plan2d/PlanView', () => ({
  cancelAllTools: () => false,
  PlanView: () => {
    useEffect(() => {
      mounts.plan++;
      return () => {
        mounts.planGone++;
      };
    }, []);
    return <div data-testid="mock-plan" />;
  },
}));
vi.mock('../viewport3d/Viewport', () => ({
  default: function MockViewport() {
    useEffect(() => {
      mounts.view++;
      return () => {
        mounts.viewGone++;
      };
    }, []);
    return <div data-testid="mock-view" />;
  },
}));
vi.mock('./PropertiesPanel', () => ({ PropertiesPanel: () => <div data-testid="properties" /> }));
vi.mock('../objects/library/LibraryPanel', () => ({ LibraryPanel: () => <div /> }));

const main = () => document.querySelector('main')!;
const mod = (id: string) => screen.getByTestId(`module-${id}`);
const stored = () =>
  JSON.parse(localStorage.getItem('rp.layout') ?? '{}') as { slots?: unknown; mode?: unknown };
const act0 = (fn: () => void) => act(fn);

async function setup() {
  render(<Shell />);
  await screen.findByTestId('mock-view');
}

beforeEach(() => {
  localStorage.clear();
  useLayoutStore.setState({ ...DEFAULT_LAYOUT });
  useUiStore.getState().clearSelection();
  Object.assign(mounts, { plan: 0, planGone: 0, view: 0, viewGone: 0 });
});
afterEach(cleanup);

describe('Default layout', () => {
  it('puts plan left, 3D top right and Properties bottom right', async () => {
    await setup();
    expect(main()).toHaveAttribute('data-layout-mode', 'default');
    expect(mod('plan')).toHaveAttribute('data-slot', 'left');
    expect(mod('view3d')).toHaveAttribute('data-slot', 'topRight');
    expect(mod('props')).toHaveAttribute('data-slot', 'bottomRight');
    expect(screen.getByTestId('panel')).toContainElement(screen.getByTestId('properties'));
  });

  it('keeps one stable test id per pane', async () => {
    await setup();
    for (const id of ['panel', 'splitter-plan', 'splitter-viewport', 'splitter-split']) {
      expect(screen.getAllByTestId(id)).toHaveLength(1);
    }
  });

  it('the Move to select swaps two modules and lists the other slots', async () => {
    await setup();
    const select = screen.getByTestId<HTMLSelectElement>('move-plan');
    const options = [...select.options].map((o) => o.textContent);
    expect(options).toEqual(['Move to…', 'Top right', 'Bottom right']);
    fireEvent.change(select, { target: { value: 'topRight' } });
    expect(mod('plan')).toHaveAttribute('data-slot', 'topRight');
    expect(mod('view3d')).toHaveAttribute('data-slot', 'left');
    expect(mod('props')).toHaveAttribute('data-slot', 'bottomRight');
    expect(select.value).toBe('');
    expect(stored().slots).toEqual({
      left: 'view3d',
      topRight: 'plan',
      bottomRight: 'props',
    });
  });
});

describe('Full screen', () => {
  it('the maximise button and a header double-click toggle it', async () => {
    await setup();
    fireEvent.click(screen.getByTestId('maximise-plan'));
    expect(main()).toHaveAttribute('data-layout-mode', 'fullscreen');
    expect(mod('plan')).toHaveAttribute('data-role', 'main');
    expect(mod('view3d')).toHaveAttribute('data-role', 'hidden');
    expect(mod('props')).toHaveAttribute('data-role', 'floating');
    fireEvent.click(screen.getByTestId('maximise-plan'));
    expect(main()).toHaveAttribute('data-layout-mode', 'default');

    fireEvent.doubleClick(screen.getByTestId('header-view3d'));
    expect(main()).toHaveAttribute('data-layout-mode', 'fullscreen');
    expect(mod('view3d')).toHaveAttribute('data-role', 'main');
    fireEvent.doubleClick(screen.getByTestId('header-view3d'));
    expect(main()).toHaveAttribute('data-layout-mode', 'default');
  });

  it('a double-click on a header button does not toggle it', async () => {
    await setup();
    fireEvent.doubleClick(screen.getByTestId('maximise-plan'));
    expect(main()).toHaveAttribute('data-layout-mode', 'default');
    fireEvent.doubleClick(screen.getByTestId('move-plan'));
    expect(main()).toHaveAttribute('data-layout-mode', 'default');
  });

  it('the header switch shows the other view', async () => {
    await setup();
    fireEvent.change(screen.getByTestId('layout-mode'), { target: { value: 'fullscreen' } });
    expect(mod('view3d')).toHaveAttribute('data-role', 'main');
    fireEvent.click(screen.getByTestId('show-other'));
    expect(mod('plan')).toHaveAttribute('data-role', 'main');
    expect(mod('view3d')).toHaveAttribute('data-role', 'hidden');
  });

  it('Escape leaves only when it had nothing else to do', async () => {
    await setup();
    fireEvent.click(screen.getByTestId('maximise-plan'));
    act0(() => useUiStore.getState().select('wall', ['w1']));
    act0(() => handleKey(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(useUiStore.getState().selection.ids).toEqual([]);
    expect(main()).toHaveAttribute('data-layout-mode', 'fullscreen');
    act0(() => handleKey(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(main()).toHaveAttribute('data-layout-mode', 'default');
  });

  it('Escape does nothing to the layout outside Full screen', async () => {
    await setup();
    fireEvent.change(screen.getByTestId('layout-mode'), { target: { value: 'split' } });
    act0(() => handleKey(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(main()).toHaveAttribute('data-layout-mode', 'split');
  });
});

describe('Split, Overlay and floating Properties', () => {
  it('pop-out goes to Split and dock goes back to Default', async () => {
    await setup();
    fireEvent.click(screen.getByTestId('popout-props'));
    expect(main()).toHaveAttribute('data-layout-mode', 'split');
    expect(mod('props')).toHaveAttribute('data-role', 'floating');
    expect(screen.queryByTestId('popout-props')).toBeNull();
    expect(screen.getByTestId('props-resize')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('dock-props'));
    expect(main()).toHaveAttribute('data-layout-mode', 'default');
    expect(screen.queryByTestId('props-resize')).toBeNull();
  });

  it('the swap button exchanges the two views in Split and Overlay', async () => {
    await setup();
    fireEvent.change(screen.getByTestId('layout-mode'), { target: { value: 'split' } });
    expect(mod('plan')).toHaveAttribute('data-pane', 'left');
    fireEvent.click(screen.getByTestId('swap-views'));
    expect(mod('view3d')).toHaveAttribute('data-pane', 'left');
    expect(mod('plan')).toHaveAttribute('data-pane', 'right');

    fireEvent.change(screen.getByTestId('layout-mode'), { target: { value: 'overlay' } });
    expect(mod('plan')).toHaveAttribute('data-role', 'main');
    expect(mod('view3d')).toHaveAttribute('data-role', 'mini');
    expect(mod('view3d')).toHaveAttribute('data-corner', 'br');
    fireEvent.click(screen.getByTestId('swap-views'));
    expect(mod('view3d')).toHaveAttribute('data-role', 'main');
    expect(mod('plan')).toHaveAttribute('data-role', 'mini');
  });
});

describe('mounting', () => {
  it('never remounts the plan or the 3D view across mode and arrangement changes', async () => {
    await setup();
    const plan = screen.getByTestId('mock-plan');
    const view = screen.getByTestId('mock-view');
    const modes: LayoutMode[] = [
      'fullscreen',
      'split',
      'overlay',
      'default',
      'overlay',
      'fullscreen',
    ];
    for (const m of modes) {
      fireEvent.change(screen.getByTestId('layout-mode'), { target: { value: m } });
    }
    fireEvent.click(screen.getByTestId('maximise-view3d'));
    fireEvent.click(screen.getByTestId('maximise-plan'));
    fireEvent.doubleClick(screen.getByTestId('header-plan'));
    fireEvent.change(screen.getByTestId('layout-mode'), { target: { value: 'default' } });
    fireEvent.change(screen.getByTestId('move-plan'), { target: { value: 'bottomRight' } });
    fireEvent.change(screen.getByTestId('move-view3d'), { target: { value: 'topRight' } });
    fireEvent.click(screen.getByTestId('popout-props'));
    fireEvent.click(screen.getByTestId('swap-views'));
    fireEvent.click(screen.getByTestId('dock-props'));

    expect(mounts).toEqual({ plan: 1, planGone: 0, view: 1, viewGone: 0 });
    expect(screen.getByTestId('mock-plan')).toBe(plan);
    expect(screen.getByTestId('mock-view')).toBe(view);
  });

  it('shows the Layout select with the four modes', async () => {
    await setup();
    const select = screen.getByTestId<HTMLSelectElement>('layout-mode');
    expect([...select.options].map((o) => o.textContent)).toEqual([
      'Default',
      'Full screen',
      'Split',
      'Overlay',
    ]);
    fireEvent.change(select, { target: { value: 'overlay' } });
    expect(stored().mode).toBe('overlay');
  });
});
