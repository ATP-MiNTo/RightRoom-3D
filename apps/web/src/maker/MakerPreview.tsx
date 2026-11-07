import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useEffect, useMemo, useState } from 'react';
import {
  BoxGeometry,
  CylinderGeometry,
  EdgesGeometry,
  Matrix4,
  SphereGeometry,
  type BufferGeometry,
  type Group,
} from 'three';
import { bakedDims, MAKER_SEGMENTS, shapeMatrix } from '@rp/geometry';
import type { MakerShape } from '@rp/schema';
import { toMetres } from '@rp/units';
import { selectTheme, VIEWPORT_BG } from '../store/theme';
import { useUiStore } from '../store/uiStore';
import { solveShapes } from './csg';
import { buildSolidGroup, disposeGroup } from './meshBuild';
import { useMaker } from './makerStore';

/** How long to wait after the last edit before rebuilding the preview. */
export const PREVIEW_DEBOUNCE_MS = 100;

/** The shape's own geometry in metres, centred on its origin. */
function outlineGeometry(s: MakerShape): BufferGeometry {
  if (s.kind === 'box')
    return new BoxGeometry(toMetres(s.size.x), toMetres(s.size.y), toMetres(s.size.z));
  if (s.kind === 'cylinder')
    return new CylinderGeometry(
      toMetres(s.radius),
      toMetres(s.radius),
      toMetres(s.height),
      MAKER_SEGMENTS,
    );
  return new SphereGeometry(toMetres(s.radius), MAKER_SEGMENTS, MAKER_SEGMENTS / 2);
}

/** Position in metres, rotation in the maker's XYZ degrees. */
function outlineMatrix(s: MakerShape): Matrix4 {
  const m = new Matrix4().fromArray(shapeMatrix({ x: 0, y: 0, z: 0 }, s.rotation));
  return m.setPosition(toMetres(s.position.x), toMetres(s.position.y), toMetres(s.position.z));
}

/** The selected shape as a translucent solid with edges, so a subtract shape stays visible. */
function SelectedOutline({ shape }: { shape: MakerShape }) {
  const invalidate = useThree((s) => s.invalidate);
  const geometry = useMemo(() => outlineGeometry(shape), [shape]);
  const edges = useMemo(() => new EdgesGeometry(geometry, 20), [geometry]);
  const matrix = useMemo(() => outlineMatrix(shape), [shape]);
  useEffect(() => {
    invalidate();
    return () => {
      geometry.dispose();
      edges.dispose();
    };
  }, [geometry, edges, invalidate]);
  const color = shape.operation === 'subtract' ? '#ff4d4d' : '#3d8bff';
  return (
    <group matrixAutoUpdate={false} matrix={matrix} data-testid="maker-outline">
      <mesh geometry={geometry}>
        <meshBasicMaterial color={color} transparent opacity={0.3} depthWrite={false} />
      </mesh>
      <lineSegments geometry={edges}>
        <lineBasicMaterial color={color} />
      </lineSegments>
    </group>
  );
}

function Background() {
  const color = useUiStore((s) => VIEWPORT_BG[selectTheme(s)]);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [color, invalidate]);
  return <color attach="background" args={[color]} />;
}

function SolidObject({ group }: { group: Group }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    invalidate();
    return () => disposeGroup(group);
  }, [group, invalidate]);
  return <primitive object={group} />;
}

/** Rebuilds the boolean result 100 ms after the last edit and reports its size and any failure. */
function useSolid(): Group | null {
  const shapes = useMaker((s) => s.shapes);
  const [group, setGroup] = useState<Group | null>(null);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      solveShapes(shapes).then(
        (solid) => {
          if (!live) return;
          useMaker.getState().setResult({
            dims: solid ? bakedDims(solid.bounds) : null,
            error: null,
          });
          setGroup(solid ? buildSolidGroup(solid) : null);
        },
        (e: unknown) => {
          if (!live) return;
          useMaker
            .getState()
            .setResult({ dims: null, error: e instanceof Error ? e.message : String(e) });
        },
      );
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [shapes]);
  return group;
}

/** The 3D preview: the CSG result, a floor grid, and the selected shape's outline. */
export function MakerPreview() {
  const group = useSolid();
  const selected = useMaker((s) => s.shapes.find((x) => x.id === s.selectedId));
  return (
    <Canvas
      frameloop="demand"
      data-testid="maker-canvas"
      camera={{ position: [1.6, 1.3, 1.9], fov: 50, near: 0.05, far: 100 }}
    >
      <Background />
      <ambientLight intensity={0.9} />
      <directionalLight position={[3, 5, 2]} intensity={2} />
      <directionalLight position={[-3, 2, -2]} intensity={0.6} />
      <gridHelper args={[4, 40, '#7d8794', '#aab2bd']} />
      {group && <SolidObject key={group.id} group={group} />}
      {selected && <SelectedOutline shape={selected} />}
      <OrbitControls makeDefault enableDamping={false} target={[0, 0.2, 0]} />
    </Canvas>
  );
}
