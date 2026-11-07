import { lazy, Suspense, useEffect, useState } from 'react';
import { LibraryPanel } from '../objects/library/LibraryPanel';
import { PlanView } from '../plan2d/PlanView';
import { PropertiesPanel } from './PropertiesPanel';
import { ProjectsDialog } from './ProjectsDialog';
import { SaveStatus } from './SaveStatus';
import { Toolbar } from './Toolbar';
import { installShortcuts } from './shortcuts';
import { useThemeSync } from './useThemeSync';

const Viewport = lazy(() => import('../viewport3d/Viewport'));

export function Shell() {
  const [projects, setProjects] = useState(false);
  const [library, setLibrary] = useState(false);
  useThemeSync();
  useEffect(() => installShortcuts(), []);
  return (
    <div className="app">
      <Toolbar onProjects={() => setProjects((v) => !v)} onLibrary={() => setLibrary((v) => !v)} />
      <p className="narrow-note">
        Room Planner needs a window at least 1024 px wide for drawing and editing.
      </p>
      <main>
        <section className="plan-pane" aria-label="Floor plan">
          <PlanView />
        </section>
        <section className="side">
          <div className="viewport" aria-label="3D view">
            <Suspense fallback={<p className="hint">Loading 3D view…</p>}>
              <Viewport />
            </Suspense>
          </div>
          <div className="panel">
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
