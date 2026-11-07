import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useEffect } from 'react';
import { ACESFilmicToneMapping } from 'three';
import { useProjectStore } from '../store/projectStore';
import { useObjectIds } from '../store/selectors';
import { LevelGeometry } from './LevelGeometry';
import { Lights } from './Lights';
import { ObjectMesh } from './ObjectMesh';
import { startGeometry } from './geometryClient';
import { frameCamera } from './cameraRig';
import { useLayoutStore } from '../app/layoutStore';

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
function LayoutRedraw() {
  const invalidate = useThree((s) => s.invalidate);
  const mode = useLayoutStore((s) => s.mode);
  const primary = useLayoutStore((s) => s.primary);
  const slots = useLayoutStore((s) => s.slots);
  useEffect(() => invalidate(), [invalidate, mode, primary, slots]);
  return null;
}

function Scene() {
  const ids = useObjectIds();
  return (
    <>
      <CameraFit />
      <LayoutRedraw />
      <Lights />
      <LevelGeometry />
      {ids.map((id) => (
        <ObjectMesh key={id} id={id} />
      ))}
    </>
  );
}

/** The 3D view. Renders on demand: only when the scene or the camera changes. */
export default function Viewport() {
  useEffect(() => startGeometry(), []);
  return (
    <Canvas
      frameloop="demand"
      data-testid="viewport3d"
      camera={{ position: [6, 7, 9], fov: 50, near: 0.1, far: 200 }}
      gl={{ antialias: true, toneMapping: ACESFilmicToneMapping }}
      onCreated={({ camera, controls }) =>
        frameCamera(camera, controls, useProjectStore.getState().project)
      }
    >
      <color attach="background" args={['#dfe3e8']} />
      <Scene />
      <OrbitControls makeDefault enableDamping={false} target={[2, 0, 2]} />
    </Canvas>
  );
}
