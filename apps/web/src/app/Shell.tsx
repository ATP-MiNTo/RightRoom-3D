import { lazy, Suspense, useEffect, useState } from 'react';
import { LibraryPanel } from '../objects/library/LibraryPanel';
import { PlanView } from '../plan2d/PlanView';
import { PropertiesPanel } from './PropertiesPanel';
import { ProjectsDialog } from './ProjectsDialog';
import { SaveStatus } from './SaveStatus';
import { Toolbar } from './Toolbar';
import { ModuleFrame } from './ModuleFrame';
import { PaneGrid } from './PaneGrid';
import { installShortcuts } from './shortcuts';

const Viewport = lazy(() => import('../viewport3d/Viewport'));

export function Shell() {
  const [projects, setProjects] = useState(false);
  const [library, setLibrary] = useState(false);
  useEffect(() => installShortcuts(), []);

  return (
    <div className="app">
      <Toolbar onProjects={() => setProjects((v) => !v)} onLibrary={() => setLibrary((v) => !v)} />
      <p className="narrow-note">
        Room Planner needs a window at least 1024 px wide for drawing and editing.
      </p>
      <PaneGrid>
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
      </PaneGrid>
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
