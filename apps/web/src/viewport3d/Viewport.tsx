import { Canvas, useThree } from '@react-three/fiber';
import { lazy, Suspense, useEffect, useState } from 'react';
import { ACESFilmicToneMapping } from 'three';
import { QUALITY_LEVELS, ssrLevelOf } from '../lights/quality';
import { selectTheme, VIEWPORT_BG } from '../store/theme';
import { selectQuality, useUiStore } from '../store/uiStore';
import { useObjectIds } from '../store/selectors';
import { LevelGeometry } from './LevelGeometry';
import { Lights } from './Lights';
import { MoveLamp3d } from './MoveLamp3d';
import { MoveObject3d } from './MoveObject3d';
import { ObjectMesh } from './ObjectMesh';
import { PartBatchLayer } from './PartBatchLayer';
import { QualityGuard } from './QualityGuard';
import { ShadowCache } from './ShadowCache';
import { ViewCapture } from './ViewCapture';
import { startGeometry } from './geometryClient';
import { applyGhostOpacity } from './ghost';
import { CAMERA_UP } from './cameraRig';
import { CameraControls, CameraFit } from './Cameras';
import { installGlassLight } from './glassLight';

// every lit material dims the light through window panes; before the first shader compiles
installGlassLight();

// Only the levels with ambient occlusion load the postprocessing code.
const AmbientOcclusion = lazy(() => import('./AmbientOcclusion'));

/** The canvas renders on demand, so ask for a frame whenever a layout change may have shown it again. */
function LayoutRedraw({ redrawKey }: { redrawKey: string }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [invalidate, redrawKey]);
  return null;
}

/** Sets the clear colour from the app theme and repaints the demand-driven canvas. */
function Background() {
  const color = useUiStore((s) => VIEWPORT_BG[selectTheme(s)]);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [color, invalidate]);
  return <color attach="background" args={[color]} />;
}

/**
 * Compare mode: keeps the ghost materials at the slider's opacity. A slider change only writes
 * the materials' `opacity` and asks for a frame.
 */
function GhostOpacity() {
  const opacity = useUiStore((s) => s.compareOpacity / 100);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (applyGhostOpacity(opacity)) invalidate();
  }, [opacity, invalidate]);
  return null;
}

/**
 * Screen-space ambient occlusion when the level in use has it, with screen-space reflections at
 * the levels that have those; otherwise the plain render. It reads the level through
 * `selectQuality`, so a frame guard drop from 4 to 3 turns the reflections off and one below 3
 * removes the composer.
 */
function Effects() {
  const ao = useUiStore((s) => QUALITY_LEVELS[selectQuality(s)].ao);
  const reflections = useUiStore((s) => ssrLevelOf(selectQuality(s)));
  if (ao === 'none') return null;
  return (
    <Suspense fallback={null}>
      <AmbientOcclusion level={ao} reflections={reflections} />
    </Suspense>
  );
}

function Scene({ redrawKey, editable }: { redrawKey: string; editable: boolean }) {
  const ids = useObjectIds();
  // ghost components exist only while some room compares another design
  const comparing = useUiStore((s) => Object.keys(s.compare).length > 0);
  return (
    <>
      <CameraFit />
      <LayoutRedraw redrawKey={redrawKey} />
      <Lights />
      {editable && <MoveObject3d />}
      {editable && <MoveLamp3d />}
      <LevelGeometry />
      <PartBatchLayer />
      {ids.map((id) => (
        <ObjectMesh key={id} id={id} />
      ))}
      {comparing && ids.map((id) => <ObjectMesh key={`ghost-${id}`} id={id} ghost />)}
      {comparing && <GhostOpacity />}
    </>
  );
}

/**
 * The 3D view. Renders on demand: only when the scene or the camera changes, or `redrawKey`
 * changes (the parent changes it when a layout change may have shown the view again). With
 * `editable` false (the phone) nothing can be moved, so a double-click arms nothing. The canvas
 * container takes focus so the walk camera's keys reach it.
 */
export default function Viewport({
  redrawKey,
  editable = true,
}: {
  redrawKey: string;
  editable?: boolean;
}) {
  useEffect(() => startGeometry(), []);
  const dpr = useUiStore((s) => QUALITY_LEVELS[selectQuality(s)].dpr);
  // read once: the canvas makes its camera from these, and the controls take over from there
  const [camera] = useState(() => ({
    position: [6, 7, 9] as [number, number, number],
    up: [...CAMERA_UP[useUiStore.getState().cameraMode]] as [number, number, number],
    fov: 50,
    near: 0.1,
    far: 200,
  }));
  return (
    <Canvas
      frameloop="demand"
      dpr={dpr}
      shadows="percentage"
      data-testid="viewport3d"
      tabIndex={0}
      aria-label="3D view"
      camera={camera}
      gl={{ antialias: true, toneMapping: ACESFilmicToneMapping }}
    >
      <Background />
      <QualityGuard />
      <ShadowCache />
      <ViewCapture />
      <Scene redrawKey={redrawKey} editable={editable} />
      <Effects />
      <CameraControls />
    </Canvas>
  );
}
