import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useUiStore } from '../store/uiStore';
import { DEFAULT_LAYOUT, type LayoutMode } from './layout';
import { useLayoutStore } from './layoutStore';
import { handleKey } from './shortcuts';
import { useWorkArea } from './workAreaStore';
import { Shell } from './Shell';
import { useAppView } from './appViewStore';

const renders = vi.hoisted(() => ({ plan: 0 }));
const mounts = vi.hoisted(() => ({ plan: 0, planGone: 0, view: 0, viewGone: 0 }));

vi.mock('../plan2d/PlanView', () => ({
  cancelAllTools: () => false,
  PlanView: () => {
    renders.plan++;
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
vi.mock('../maker/MakerView', () => ({ default: () => <div data-testid="mock-maker" /> }));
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
  useAppView.setState({ view: 'design', itemId: null });
  localStorage.clear();
  useLayoutStore.setState({ ...DEFAULT_LAYOUT });
  useUiStore.getState().clearSelection();
  useWorkArea.setState({ area: null });
  Object.assign(mounts, { plan: 0, planGone: 0, view: 0, viewGone: 0 });
  renders.plan = 0;
  frames = new Map();
  let next = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.set(++next, cb);
    return next;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        resize = cb;
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.className = '';
});

let frames = new Map<number, FrameRequestCallback>();
const flushFrames = () => {
  const pending = [...frames.values()];
  frames = new Map();
  pending.forEach((cb) => cb(0));
};
let resize: () => void = () => undefined;
const escape = () => act0(() => handleKey(new KeyboardEvent('keydown', { key: 'Escape' })));
/** Gives the work area (`main`) a size, as a browser would; jsdom has no layout. */
function sizeWorkArea(w: number, h: number) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    return (
      this.tagName === 'MAIN'
        ? { x: 0, y: 0, left: 0, top: 0, width: w, height: h, right: w, bottom: h }
        : { x: 0, y: 0, left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 }
    ) as DOMRect;
  });
}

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

describe('footer', () => {
  it('ends with the app version', async () => {
    await setup();
    const version = readFileSync(join(import.meta.dirname, '../../../../VERSION'), 'utf8').trim();
    const footer = document.querySelector('footer')!;
    expect(footer.lastElementChild).toBe(screen.getByTestId('app-version'));
    expect(footer).toHaveTextContent(`v${version}`);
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

describe('the small window', () => {
  const dragMini = (pointerId = 1) => {
    const header = screen.getByTestId('header-view3d');
    fireEvent.pointerDown(header, { pointerId, button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(header, { pointerId, clientX: 160, clientY: 140 });
    flushFrames();
    return header;
  };

  it('a cancelled drag clears the inline position and keeps the corner', async () => {
    sizeWorkArea(1400, 900);
    await setup();
    fireEvent.change(screen.getByTestId('layout-mode'), { target: { value: 'overlay' } });
    const header = dragMini();
    const el = mod('view3d');
    expect(el.style.left).toBe('60px');
    expect(el.style.top).toBe('40px');

    fireEvent.pointerCancel(header, { pointerId: 1 });
    for (const k of ['left', 'top', 'right', 'bottom'])
      expect(el.style.getPropertyValue(k)).toBe('');
    expect(el).toHaveAttribute('data-corner', 'br');
    expect(useLayoutStore.getState().miniCorner).toBe('br');
    expect(stored().mode).toBe('overlay');
  });

  it('Escape during the drag cancels it the same way', async () => {
    sizeWorkArea(1400, 900);
    await setup();
    fireEvent.change(screen.getByTestId('layout-mode'), { target: { value: 'overlay' } });
    const header = dragMini();
    escape();
    expect(mod('view3d').style.left).toBe('');
    fireEvent.pointerUp(header, { pointerId: 1, clientX: 160, clientY: 140 });
    expect(mod('view3d').style.left).toBe('');
    expect(useLayoutStore.getState().miniCorner).toBe('br');
  });

  it('steps aside while Properties covers its corner and returns when it leaves', async () => {
    sizeWorkArea(1400, 900);
    await setup();
    act0(() => useLayoutStore.setState({ miniCorner: 'tr' }));
    fireEvent.change(screen.getByTestId('layout-mode'), { target: { value: 'overlay' } });
    // Properties defaults to the top right, so the stored top right corner is covered
    expect(mod('view3d')).toHaveAttribute('data-corner', 'br');
    expect(useLayoutStore.getState().miniCorner).toBe('tr');
    expect(stored()).toMatchObject({ miniCorner: 'tr' });

    act0(() => useLayoutStore.getState().setPropsRect({ x: 12, y: 12, w: 340, h: 560 }));
    expect(mod('view3d')).toHaveAttribute('data-corner', 'tr');
    expect(useLayoutStore.getState().miniCorner).toBe('tr');

    // Properties back at its default position covers the corner again
    act0(() => useLayoutStore.getState().setPropsRect(null));
    expect(mod('view3d')).toHaveAttribute('data-corner', 'br');
    expect(useLayoutStore.getState().miniCorner).toBe('tr');
  });
});

describe('Escape', () => {
  it('after choosing from the Layout select returns from Full screen', async () => {
    await setup();
    const select = screen.getByTestId('layout-mode');
    fireEvent.change(select, { target: { value: 'fullscreen' } });
    expect(main()).toHaveAttribute('data-layout-mode', 'fullscreen');
    const handled = fireEvent.keyDown(select, { key: 'Escape' });
    expect(handled).toBe(false);
    expect(main()).toHaveAttribute('data-layout-mode', 'default');
    expect(select).toHaveValue('default');
  });

  it('during a Properties drag cancels only the drag', async () => {
    await setup();
    fireEvent.change(screen.getByTestId('layout-mode'), { target: { value: 'fullscreen' } });
    const header = screen.getByTestId('header-props');
    fireEvent.pointerDown(header, { pointerId: 1, button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(header, { pointerId: 1, clientX: 40, clientY: 70 });
    flushFrames();
    expect(mod('props').style.getPropertyValue('--props-x')).not.toBe('');
    const before = useLayoutStore.getState().propsRect;

    escape();
    expect(main()).toHaveAttribute('data-layout-mode', 'fullscreen');
    fireEvent.pointerUp(header, { pointerId: 1, clientX: 40, clientY: 70 });
    expect(main()).toHaveAttribute('data-layout-mode', 'fullscreen');
    expect(useLayoutStore.getState().propsRect).toEqual(before);
    expect(before).toBeNull();

    // with the drag gone, the next Escape leaves Full screen as usual
    escape();
    expect(main()).toHaveAttribute('data-layout-mode', 'default');
  });
});

describe('re-rendering', () => {
  it('does not re-render the plan for a Properties rectangle, a corner or a resize', async () => {
    sizeWorkArea(1400, 900);
    await setup();
    const before = renders.plan;
    expect(before).toBeGreaterThan(0);

    act0(() => useLayoutStore.getState().setPropsRect({ x: 20, y: 20, w: 300, h: 300 }));
    act0(() => useLayoutStore.getState().setMiniCorner('tl'));
    act0(() => useLayoutStore.getState().setSideW(500));
    sizeWorkArea(1200, 800);
    act0(() => resize());
    expect(useWorkArea.getState().area).toEqual({ w: 1200, h: 800 });
    expect(renders.plan).toBe(before);
  });
});

describe('3D maker view', () => {
  it('replaces the panes (and so the only WebGL canvas) while open, and brings them back', async () => {
    await setup();
    expect(mounts.viewGone).toBe(0);
    act(() => useAppView.getState().openMaker());
    await screen.findByTestId('mock-maker');
    expect(document.querySelector('main')).toBeNull();
    // the design toolbar (project Undo, tools, Snap) is hidden; only the maker's own bar shows
    expect(screen.queryByTestId('open-projects')).toBeNull();
    expect(screen.queryByTestId('tool-select')).toBeNull();
    expect(screen.queryByTestId('mock-view')).toBeNull();
    expect(mounts.viewGone).toBe(1);
    act(() => useAppView.getState().closeMaker());
    await screen.findByTestId('mock-view');
    expect(screen.queryByTestId('mock-maker')).toBeNull();
    expect(screen.getByTestId('open-projects')).toBeInTheDocument();
  });
});
