import { lazy, Suspense } from 'react';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { useLayoutStore } from './layoutStore';
import { QualityGuardNotice } from './QualityGuardNotice';
import { SkyControls } from './SkyControls';
import { CameraSwitch, WalkPad } from './CameraSwitch';

const Viewport = lazy(() => import('../viewport3d/Viewport'));

/**
 * The 3D view with its overlays. It tells the on-demand canvas when a layout change may have shown
 * it again, and it subscribes here, not in `Viewport`, so the 3D view does not depend on the
 * layout store. With `viewOnly` (the phone) the only overlays are the camera switch (and the walk
 * buttons while walking) and the frame guard's notice: no door swing toggle, no moving hints, no
 * sky controls (the phone sidebar holds those).
 */
export function ViewportModule({ viewOnly = false }: { viewOnly?: boolean }) {
  const redrawKey = useLayoutStore((s) => {
    if (viewOnly) return 'phone';
    const { left, topRight, bottomRight } = s.slots;
    return `${s.mode}|${s.primary}|${left},${topRight},${bottomRight}`;
  });
  const doorSwings = useUiStore((s) => s.doorSwings);
  const setDoorSwings = useUiStore((s) => s.setDoorSwings);
  const armedId = useUiStore((s) => s.armedObject);
  const armed = useProjectStore((s) => armedId !== null && !!s.project.objects[armedId]);
  const walking = useUiStore((s) => s.cameraMode === 'walk');
  return (
    <>
      <Suspense fallback={<p className="hint">Loading 3D view…</p>}>
        <Viewport redrawKey={redrawKey} editable={!viewOnly} />
      </Suspense>
      <div className="viewport-bar">
        <CameraSwitch />
        {!viewOnly && (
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
        )}
      </div>
      {walking && <WalkPad />}
      {walking && !armed && (
        <p className="viewport-hint" role="status" data-testid="walk-hint">
          {viewOnly
            ? 'Drag to look, hold an arrow to walk'
            : 'Drag to look, W A S D or arrow keys to walk, Shift to go faster'}
        </p>
      )}
      {!viewOnly && <SkyControls />}
      {!viewOnly && armed && (
        <p className="viewport-hint" role="status" data-testid="move3d-hint">
          Drag to move, Shift-drag for height, Esc to stop
        </p>
      )}
      <QualityGuardNotice />
    </>
  );
}
