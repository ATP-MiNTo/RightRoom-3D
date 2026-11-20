import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { lazy, Suspense, useEffect } from 'react';
import { ACESFilmicToneMapping } from 'three';
import { QUALITY_LEVELS } from '../lights/quality';
import { selectTheme, VIEWPORT_BG } from '../store/theme';
import { useUiStore } from '../store/uiStore';
import { useProjectStore } from '../store/projectStore';
import { useObjectIds } from '../store/selectors';
import { LevelGeometry } from './LevelGeometry';
import { Lights } from './Lights';
import { MoveLamp3d } from './MoveLamp3d';
import { MoveObject3d } from './MoveObject3d';
import { ObjectMesh } from './ObjectMesh';
import { startGeometry } from './geometryClient';
import { frameCamera } from './cameraRig';

// Only the levels with ambient occlusion load the postprocessing code.
const AmbientOcclusion = lazy(() => import('./AmbientOcclusion'));

/** Re-frames the orbit camera whenever a different project is loaded. */
function CameraFit() {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(
    () =>
      useProjectStore.subscribe((s, prev) => {
        if (s.change.version !== prev.change.version && s.change.kind === 'load') {
          frameCamera(camera, controls, s.project);
          invalidate();
        }
      }),
    [camera, controls, invalidate],
  );
  return null;
}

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

/** Screen-space ambient occlusion when the quality level has it; otherwise the plain render. */
function Effects() {
  const ao = useUiStore((s) => QUALITY_LEVELS[s.quality].ao);
  if (ao === 'none') return null;
  return (
    <Suspense fallback={null}>
      <AmbientOcclusion level={ao} />
    </Suspense>
  );
}

function Scene({ redrawKey, editable }: { redrawKey: string; editable: boolean }) {
  const ids = useObjectIds();
  return (
    <>
      <CameraFit />
      <LayoutRedraw redrawKey={redrawKey} />
      <Lights />
      {editable && <MoveObject3d />}
      {editable && <MoveLamp3d />}
      <LevelGeometry />
      {ids.map((id) => (
        <ObjectMesh key={id} id={id} />
      ))}
    </>
  );
}

/**
 * The 3D view. Renders on demand: only when the scene or the camera changes, or `redrawKey`
 * changes (the parent changes it when a layout change may have shown the view again). With
 * `editable` false (the phone) nothing can be moved, so a double-click arms nothing.
 */
export default function Viewport({
  redrawKey,
  editable = true,
}: {
  redrawKey: string;
  editable?: boolean;
}) {
  useEffect(() => startGeometry(), []);
  const dpr = useUiStore((s) => QUALITY_LEVELS[s.quality].dpr);
  return (
    <Canvas
      frameloop="demand"
      dpr={dpr}
      shadows="percentage"
      data-testid="viewport3d"
      camera={{ position: [6, 7, 9], fov: 50, near: 0.1, far: 200 }}
      gl={{ antialias: true, toneMapping: ACESFilmicToneMapping }}
      onCreated={({ camera, controls }) =>
        frameCamera(camera, controls, useProjectStore.getState().project)
      }
    >
      <Background />
      <Scene redrawKey={redrawKey} editable={editable} />
      <Effects />
      <OrbitControls makeDefault enableDamping={false} target={[2, 0, 2]} />
    </Canvas>
  );
}
