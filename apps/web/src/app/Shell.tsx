import { lazy, Suspense, useEffect, useState } from 'react';
import { PlanView } from '../plan2d/PlanView';
import { PropsModule } from './PropsModule';
import { ProjectsDialog } from './ProjectsDialog';
import { SaveStatus } from './SaveStatus';
import { SkyControls } from './SkyControls';
import { Toolbar } from './Toolbar';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { useLayoutStore } from './layoutStore';
import { ModuleFrame } from './ModuleFrame';
import { PaneGrid } from './PaneGrid';
import { installShortcuts } from './shortcuts';
import { useAppView } from './appViewStore';

const Viewport = lazy(() => import('../viewport3d/Viewport'));
const MakerView = lazy(() => import('../maker/MakerView'));
const MaterialsDialog = lazy(() => import('./MaterialsDialog'));
const CalibrationDialog = lazy(() => import('../materials/CalibrationDialog'));

/**
 * Tells the on-demand canvas when a layout change may have shown it again. It subscribes here, not
 * in `Viewport`, so the 3D view does not depend on the layout store.
 */
function ViewportModule() {
  const redrawKey = useLayoutStore((s) => {
    const { left, topRight, bottomRight } = s.slots;
    return `${s.mode}|${s.primary}|${left},${topRight},${bottomRight}`;
  });
  const doorSwings = useUiStore((s) => s.doorSwings);
  const setDoorSwings = useUiStore((s) => s.setDoorSwings);
  const armedId = useUiStore((s) => s.armedObject);
  const armed = useProjectStore((s) => armedId !== null && !!s.project.objects[armedId]);
  return (
    <>
      <Suspense fallback={<p className="hint">Loading 3D view…</p>}>
        <Viewport redrawKey={redrawKey} />
      </Suspense>
      <button
        type="button"
        className="viewport-toggle"
        data-testid="door-swings-toggle"
        aria-pressed={doorSwings}
        title="Show where doors swing open on the floor"
        onClick={() => setDoorSwings(!doorSwings)}
      >
        Door swings
      </button>
      <SkyControls />
      {armed && (
        <p className="viewport-hint" role="status" data-testid="move3d-hint">
          Drag to move, Shift-drag for height, Esc to stop
        </p>
      )}
    </>
  );
}

export function Shell() {
  const [projects, setProjects] = useState(false);
  const [library, setLibrary] = useState(false);
  const materials = useUiStore((s) => s.materialsOpen);
  const setMaterials = useUiStore((s) => s.setMaterialsOpen);
  const calibration = useUiStore((s) => s.calibration);
  const closeCalibration = useUiStore((s) => s.closeCalibration);
  const view = useAppView((s) => s.view);
  useEffect(() => installShortcuts(), []);

  return (
    <div className="app">
      {view !== 'maker' && (
        <Toolbar
          onProjects={() => setProjects((v) => !v)}
          onLibrary={() => setLibrary((v) => !v)}
          onMaterials={() => setMaterials(!materials)}
        />
      )}
      <p className="narrow-note">
        Room Planner needs a window at least 1024 px wide for drawing and editing.
      </p>
      {view === 'maker' ? (
        <Suspense fallback={<p className="hint">Loading 3D maker…</p>}>
          <MakerView />
        </Suspense>
      ) : (
        <PaneGrid>
          <ModuleFrame id="plan">
            <div className="module-body">
              <PlanView />
            </div>
          </ModuleFrame>
          <ModuleFrame id="view3d">
            <div className="module-body viewport">
              <ViewportModule />
            </div>
          </ModuleFrame>
          <ModuleFrame id="props">
            <div className="module-body panel" data-testid="panel">
              <PropsModule library={library} />
            </div>
          </ModuleFrame>
        </PaneGrid>
      )}
      <footer>
        <SaveStatus />
        <span className="hint">
          V select · W wall · D door/window · C column · B beam · S ceiling · M measure · Alt while
          dragging turns helpers off
        </span>
      </footer>
      {projects && <ProjectsDialog onClose={() => setProjects(false)} />}
      {materials && (
        <Suspense fallback={null}>
          <MaterialsDialog onClose={() => setMaterials(false)} />
        </Suspense>
      )}
      {calibration && (
        <Suspense fallback={null}>
          <CalibrationDialog
            // a new photo or material starts a fresh popup instead of reusing the old one's state
            key={`${calibration.originalAssetId}:${calibration.materialId ?? ''}`}
            originalAssetId={calibration.originalAssetId}
            {...(calibration.materialId ? { materialId: calibration.materialId } : {})}
            {...(calibration.name ? { name: calibration.name } : {})}
            onClose={closeCalibration}
          />
        </Suspense>
      )}
    </div>
  );
}
