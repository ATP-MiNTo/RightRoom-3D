import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { LibraryPanel } from '../objects/library/LibraryPanel';
import { PlanView } from '../plan2d/PlanView';
import { PropertiesPanel } from './PropertiesPanel';
import { ProjectsDialog } from './ProjectsDialog';
import { SaveStatus } from './SaveStatus';
import { Toolbar } from './Toolbar';
import { clampSideW, clampViewportH, PANEL_MIN, PLAN_MIN, SIDE_MIN, VIEWPORT_MIN } from './layout';
import { useLayoutStore } from './layoutStore';
import { Splitter } from './Splitter';
import { installShortcuts } from './shortcuts';

const Viewport = lazy(() => import('../viewport3d/Viewport'));

interface Measured {
  mainW: number;
  sideW: number;
  sideH: number;
  viewportH: number;
}

const NOT_MEASURED: Measured = { mainW: 0, sideW: 0, sideH: 0, viewportH: 0 };

function setSize(el: HTMLElement, name: string, px: number | null): void {
  if (px === null) el.style.removeProperty(name);
  else el.style.setProperty(name, `${px}px`);
}

export function Shell() {
  const [projects, setProjects] = useState(false);
  const [library, setLibrary] = useState(false);
  const main = useRef<HTMLElement>(null);
  const side = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState(NOT_MEASURED);
  const storedSideW = useLayoutStore((s) => s.sideW);
  const storedViewportH = useLayoutStore((s) => s.viewportH);
  useEffect(() => installShortcuts(), []);

  // Applies the stored sizes, clamped to the current window, then reads back what the grid made of them.
  const sync = useCallback(() => {
    const m = main.current;
    const s = side.current;
    const v = viewport.current;
    if (!m || !s || !v) return;
    const { sideW, viewportH } = useLayoutStore.getState();
    const total = m.getBoundingClientRect();
    if (total.width > 0) {
      setSize(m, '--side-w', sideW === null ? null : clampSideW(sideW, total.width));
    }
    const sideBox = s.getBoundingClientRect();
    if (sideBox.height > 0) {
      setSize(s, '--vp-h', viewportH === null ? null : clampViewportH(viewportH, sideBox.height));
    }
    const next = {
      mainW: total.width,
      sideW: s.getBoundingClientRect().width,
      sideH: sideBox.height,
      viewportH: v.getBoundingClientRect().height,
    };
    setMeasured((prev) =>
      prev.mainW === next.mainW &&
      prev.sideW === next.sideW &&
      prev.sideH === next.sideH &&
      prev.viewportH === next.viewportH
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

  useEffect(sync, [sync, storedSideW, storedViewportH]);

  const sideMax = Math.max(SIDE_MIN, measured.mainW - PLAN_MIN);
  const viewportMax = Math.max(VIEWPORT_MIN, measured.sideH - PANEL_MIN);
  return (
    <div className="app">
      <Toolbar onProjects={() => setProjects((v) => !v)} onLibrary={() => setLibrary((v) => !v)} />
      <p className="narrow-note">
        Room Planner needs a window at least 1024 px wide for drawing and editing.
      </p>
      <main ref={main}>
        <section className="plan-pane" aria-label="Floor plan">
          <PlanView />
        </section>
        <Splitter
          orientation="vertical"
          reverse
          label="Resize floor plan"
          testId="splitter-plan"
          value={Math.round(measured.sideW)}
          min={SIDE_MIN}
          max={sideMax}
          onLive={(w) => main.current && setSize(main.current, '--side-w', w)}
          onCommit={(w) => useLayoutStore.getState().setSideW(w)}
          onReset={() => useLayoutStore.getState().setSideW(null)}
        />
        <section className="side" ref={side}>
          <div className="viewport" aria-label="3D view" ref={viewport}>
            <Suspense fallback={<p className="hint">Loading 3D view…</p>}>
              <Viewport />
            </Suspense>
          </div>
          <Splitter
            orientation="horizontal"
            label="Resize 3D view"
            testId="splitter-viewport"
            value={Math.round(measured.viewportH)}
            min={VIEWPORT_MIN}
            max={viewportMax}
            onLive={(h) => side.current && setSize(side.current, '--vp-h', h)}
            onCommit={(h) => useLayoutStore.getState().setViewportH(h)}
            onReset={() => useLayoutStore.getState().setViewportH(null)}
          />
          <div className="panel" data-testid="panel">
            {library && <LibraryPanel />}
            <PropertiesPanel />
          </div>
        </section>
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
