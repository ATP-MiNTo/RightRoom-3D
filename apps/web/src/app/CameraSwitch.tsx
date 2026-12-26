import { useEffect, type PointerEvent } from 'react';
import { useUiStore, type CameraMode } from '../store/uiStore';
import { useWalkStore, type WalkHold } from '../store/walkStore';

const MODES: { mode: CameraMode; label: string; title: string }[] = [
  { mode: 'orbit', label: 'Orbit', title: 'Orbit around the room' },
  { mode: 'top', label: 'Top', title: 'Look straight down on the plan' },
  { mode: 'walk', label: 'Walk', title: 'Walk through at eye height' },
];

/** The Orbit, Top and Walk buttons over the 3D view. */
export function CameraSwitch() {
  const cameraMode = useUiStore((s) => s.cameraMode);
  return (
    <div
      className="camera-switch segmented"
      role="group"
      aria-label="Camera"
      data-testid="camera-switch"
    >
      {MODES.map(({ mode, label, title }) => (
        <button
          type="button"
          key={mode}
          data-testid={`camera-${mode}`}
          aria-pressed={cameraMode === mode}
          title={title}
          onClick={() => useUiStore.getState().setCameraMode(mode)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** A button that walks while it is held down, for touch screens. */
function HoldButton({ hold, label, text }: { hold: WalkHold; label: string; text: string }) {
  const active = useWalkStore((s) => s.hold === hold);
  const press = (e: PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    useWalkStore.getState().setHold(hold);
  };
  const lift = () => {
    if (useWalkStore.getState().hold === hold) useWalkStore.getState().setHold(0);
  };
  return (
    <button
      type="button"
      data-testid={`walk-${hold > 0 ? 'forward' : 'back'}`}
      aria-label={label}
      aria-pressed={active}
      title={label}
      onPointerDown={press}
      onPointerUp={lift}
      onPointerCancel={lift}
      onLostPointerCapture={lift}
      onContextMenu={(e) => e.preventDefault()}
    >
      {text}
    </button>
  );
}

/** Forward and back buttons over the view while walking: hold one to walk. */
export function WalkPad() {
  // nothing stays held once the buttons are gone
  useEffect(() => () => useWalkStore.getState().setHold(0), []);
  return (
    <div className="walk-pad" role="group" aria-label="Walk" data-testid="walk-pad">
      <HoldButton hold={1} label="Walk forward" text="▲" />
      <HoldButton hold={-1} label="Walk back" text="▼" />
    </div>
  );
}
