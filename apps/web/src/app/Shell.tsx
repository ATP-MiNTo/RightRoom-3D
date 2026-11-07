import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { LibraryPanel } from '../objects/library/LibraryPanel';
import { PlanView } from '../plan2d/PlanView';
import { PropertiesPanel } from './PropertiesPanel';
import { ProjectsDialog } from './ProjectsDialog';
import { SaveStatus } from './SaveStatus';
import { Toolbar } from './Toolbar';
import {
  PANEL_MIN,
  PLAN_MIN,
  SIDE_MIN,
  VIEWPORT_MIN,
  clampSideW,
  clampSplitW,
  clampViewportH,
  effectivePropsRect,
  miniSize,
  nearestFreeCorner,
} from './layout';
import { useLayoutStore } from './layoutStore';
import { ModuleFrame, setPropsVars } from './ModuleFrame';
import { Splitter } from './Splitter';
import { installShortcuts } from './shortcuts';

const Viewport = lazy(() => import('../viewport3d/Viewport'));

interface Measured {
  mainW: number;
  sideW: number;
  sideH: number;
  viewportH: number;
  splitW: number;
}

const NOT_MEASURED: Measured = { mainW: 0, sideW: 0, sideH: 0, viewportH: 0, splitW: 0 };

function setSize(el: HTMLElement, name: string, px: number | null): void {
  if (px === null) el.style.removeProperty(name);
  else el.style.setProperty(name, `${px}px`);
}

const widthOf = (m: HTMLElement, selector: string): number =>
  m.querySelector(selector)?.getBoundingClientRect().width ?? 0;

export function Shell() {
  const [projects, setProjects] = useState(false);
  const [library, setLibrary] = useState(false);
  const main = useRef<HTMLElement>(null);
  const [measured, setMeasured] = useState(NOT_MEASURED);
  const mode = useLayoutStore((s) => s.mode);
  const storedSideW = useLayoutStore((s) => s.sideW);
  const storedViewportH = useLayoutStore((s) => s.viewportH);
  const storedSplitW = useLayoutStore((s) => s.splitW);
  const slots = useLayoutStore((s) => s.slots);
  const primary = useLayoutStore((s) => s.primary);
  const propsRect = useLayoutStore((s) => s.propsRect);
  const miniCorner = useLayoutStore((s) => s.miniCorner);
  useEffect(() => installShortcuts(), []);

  // Applies the stored layout, clamped to the current window, then reads back what the grid made of it.
  const sync = useCallback(() => {
    const m = main.current;
    if (!m) return;
    const state = useLayoutStore.getState();
    const total = m.getBoundingClientRect();
    if (total.width > 0) {
      setSize(m, '--side-w', state.sideW === null ? null : clampSideW(state.sideW, total.width));
      setSize(
        m,
        '--split-w',
        state.splitW === null ? null : clampSplitW(state.splitW, total.width),
      );
    }
    if (total.height > 0) {
      setSize(
        m,
        '--vp-h',
        state.viewportH === null ? null : clampViewportH(state.viewportH, total.height),
      );
    }
    if (total.width > 0 && total.height > 0) {
      const area = { w: total.width, h: total.height };
      const rect = effectivePropsRect(state.propsRect, area);
      const props = m.querySelector<HTMLElement>('[data-module="props"]');
      if (props) setPropsVars(props, rect);
      // The small window moves to a free corner when Properties lands on it.
      if (state.mode === 'overlay') {
        const free = nearestFreeCorner(state.miniCorner, miniSize(area), area, rect);
        if (free !== state.miniCorner) state.setMiniCorner(free);
      }
    }
    const topRight = m.querySelector('[data-slot="topRight"]')?.getBoundingClientRect();
    const next = {
      mainW: total.width,
      sideW: widthOf(m, '[data-slot="topRight"]'),
      sideH: total.height,
      viewportH: topRight?.height ?? 0,
      splitW: widthOf(m, '[data-pane="left"]'),
    };
    setMeasured((prev) =>
      prev.mainW === next.mainW &&
      prev.sideW === next.sideW &&
      prev.sideH === next.sideH &&
      prev.viewportH === next.viewportH &&
      prev.splitW === next.splitW
        ? prev
        : next,
    );
  }, []);

  useEffect(() => {
    const el = main.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [sync]);

  useEffect(sync, [
    sync,
    mode,
    slots,
    primary,
    propsRect,
    miniCorner,
    storedSideW,
    storedViewportH,
    storedSplitW,
  ]);

  const sideMax = Math.max(SIDE_MIN, measured.mainW - PLAN_MIN);
  const viewportMax = Math.max(VIEWPORT_MIN, measured.sideH - PANEL_MIN);
  const splitMax = Math.max(PLAN_MIN, measured.mainW - SIDE_MIN);
  return (
    <div className="app">
      <Toolbar onProjects={() => setProjects((v) => !v)} onLibrary={() => setLibrary((v) => !v)} />
      <p className="narrow-note">
        Room Planner needs a window at least 1024 px wide for drawing and editing.
      </p>
      <main ref={main} data-layout-mode={mode}>
        <ModuleFrame id="plan">
          <div className="module-body">
            <PlanView />
          </div>
        </ModuleFrame>
        <ModuleFrame id="view3d">
          <div className="module-body viewport">
            <Suspense fallback={<p className="hint">Loading 3D view…</p>}>
              <Viewport />
            </Suspense>
          </div>
        </ModuleFrame>
        <ModuleFrame id="props">
          <div className="module-body panel" data-testid="panel">
            {library && <LibraryPanel />}
            <PropertiesPanel />
          </div>
        </ModuleFrame>
        <Splitter
          orientation="vertical"
          reverse
          label="Resize left and right columns"
          testId="splitter-plan"
          value={Math.round(measured.sideW)}
          min={SIDE_MIN}
          max={sideMax}
          onLive={(w) => main.current && setSize(main.current, '--side-w', w)}
          onCommit={(w) => useLayoutStore.getState().setSideW(w)}
          onReset={() => useLayoutStore.getState().setSideW(null)}
        />
        <Splitter
          orientation="horizontal"
          label="Resize top right and bottom right panes"
          testId="splitter-viewport"
          value={Math.round(measured.viewportH)}
          min={VIEWPORT_MIN}
          max={viewportMax}
          onLive={(h) => main.current && setSize(main.current, '--vp-h', h)}
          onCommit={(h) => useLayoutStore.getState().setViewportH(h)}
          onReset={() => useLayoutStore.getState().setViewportH(null)}
        />
        <Splitter
          orientation="vertical"
          label="Resize the split views"
          testId="splitter-split"
          value={Math.round(measured.splitW)}
          min={PLAN_MIN}
          max={splitMax}
          onLive={(w) => main.current && setSize(main.current, '--split-w', w)}
          onCommit={(w) => useLayoutStore.getState().setSplitW(w)}
          onReset={() => useLayoutStore.getState().setSplitW(null)}
        />
      </main>
      <footer>
        <SaveStatus />
        <span className="hint">
          V select · W wall · D door/window · C column · B beam · S ceiling · M measure · Alt while
          dragging turns helpers off
        </span>
      </footer>
      {projects && <ProjectsDialog onClose={() => setProjects(false)} />}
    </div>
  );
}
