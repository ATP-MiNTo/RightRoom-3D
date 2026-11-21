import { OrbitControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { MOUSE, TOUCH, type Camera } from 'three';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { frameCamera, frameTop, prepareCamera, walkPose } from './cameraRig';
import { WalkControls } from './walkControls';

/** Top-down: the primary button and one finger pan, the wheel and a pinch zoom; nothing rotates. */
const TOP_MOUSE = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
const TOP_TOUCH = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_PAN };
/**
 * Where the orbit looks until `frameCamera` has a plan to frame (an empty project keeps it): with
 * the canvas camera at (6, 7, 9) this shows the start of the plan, where the first room is drawn.
 */
const ORBIT_TARGET: [number, number, number] = [2, 0, 2];

/** Frames the camera for the mode its controls belong to. */
function frameFor(camera: Camera, controls: unknown): void {
  const { project, derived } = useProjectStore.getState();
  if (controls instanceof WalkControls) controls.place(walkPose(project, derived.rooms));
  else if (useUiStore.getState().cameraMode === 'top') frameTop(camera, controls, project);
  else frameCamera(camera, controls, project);
}

/**
 * Frames the camera whenever a mode's controls take over (so switching modes, and switching back
 * to orbit, starts from a framed view) and whenever a different project is loaded.
 */
export function CameraFit() {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const fit = () => {
      frameFor(camera, controls);
      invalidate();
    };
    if (controls) fit();
    return useProjectStore.subscribe((s, prev) => {
      if (s.change.version !== prev.change.version && s.change.kind === 'load') fit();
    });
  }, [camera, controls, invalidate]);
  return null;
}

/** The walk camera's controls, made the scene's default controls while walking. */
function WalkControl() {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const element = useThree((s) => (s.events.connected as HTMLElement | null) ?? s.gl.domElement);
  const set = useThree((s) => s.set);
  const get = useThree((s) => s.get);
  const controls = useMemo(
    () =>
      new WalkControls({
        camera,
        element,
        invalidate,
        plan: () => useProjectStore.getState().project,
      }),
    [camera, element, invalidate],
  );
  useEffect(() => {
    controls.connect();
    const old = get().controls;
    set({ controls });
    return () => {
      controls.dispose();
      set({ controls: old });
    };
  }, [controls, get, set]);
  return null;
}

/**
 * The controls for the current camera mode: orbit, top-down (orbit controls that only pan and
 * zoom, with the camera's up vector set so plan +y points down the screen) or walk. The up vector
 * is set from a store subscription, before React renders the new mode, because the orbit controls
 * read it once when they are made; a new mode remounts them.
 */
export function CameraControls() {
  const mode = useUiStore((s) => s.cameraMode);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    prepareCamera(camera, useUiStore.getState().cameraMode);
    return useUiStore.subscribe((s, prev) => {
      if (s.cameraMode !== prev.cameraMode) prepareCamera(camera, s.cameraMode);
    });
  }, [camera]);
  if (mode === 'walk') return <WalkControl />;
  if (mode === 'top')
    return (
      <OrbitControls
        key="top"
        makeDefault
        enableDamping={false}
        enableRotate={false}
        screenSpacePanning
        maxDistance={150}
        mouseButtons={TOP_MOUSE}
        touches={TOP_TOUCH}
      />
    );
  return <OrbitControls key="orbit" makeDefault enableDamping={false} target={ORBIT_TARGET} />;
}
