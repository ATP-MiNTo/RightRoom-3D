import { lazy, Suspense, useEffect, useState } from 'react';
import { PlanView } from '../plan2d/PlanView';
import { PropsModule } from './PropsModule';
import { ProjectsDialog } from './ProjectsDialog';
import { AppVersion } from './AppVersion';
import { UpdateSlot } from '../update/UpdateSlot';
import { SaveStatus } from './SaveStatus';
import { PwaNotices } from './PwaNotices';
import { StorageNotices } from './StorageNotices';
import { Toolbar } from './Toolbar';
import { useUiStore } from '../store/uiStore';
import { ModuleFrame } from './ModuleFrame';
import { PaneGrid } from './PaneGrid';
import { installShortcuts } from './shortcuts';
import { useAppView } from './appViewStore';
import { PhoneShell } from './PhoneShell';
import { usePhone } from './useMediaQuery';
import { ViewportModule } from './ViewportModule';

const MakerView = lazy(() => import('../maker/MakerView'));
const MaterialsDialog = lazy(() => import('./MaterialsDialog'));
const CalibrationDialog = lazy(() => import('../materials/CalibrationDialog'));

/** The phone width gets the view-only shell; everything wider the full editor. */
export function Shell() {
  return usePhone() ? <PhoneShell /> : <DesktopShell />;
}

function DesktopShell() {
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
          <kbd>V</kbd> select · <kbd>W</kbd> wall · <kbd>D</kbd> door/window · <kbd>C</kbd> column ·{' '}
          <kbd>B</kbd> beam · <kbd>S</kbd> ceiling · <kbd>M</kbd> measure · <kbd>Alt</kbd> while
          dragging turns helpers off
        </span>
        <UpdateSlot />
        <AppVersion />
      </footer>
      <div className="shell-notices">
        <PwaNotices />
        <StorageNotices onExport={() => setProjects(true)} />
      </div>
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
