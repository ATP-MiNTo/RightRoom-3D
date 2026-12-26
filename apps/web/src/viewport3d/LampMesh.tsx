import { memo, useEffect, useLayoutEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  LinearSRGBColorSpace,
  type MeshStandardMaterial,
  RectAreaLight,
  SphereGeometry,
  SpotLight,
} from 'three';
import {
  hasBeamAngle,
  lightBeamAngle,
  lightLength,
  lightTilt,
  type Id,
  type LightSource,
} from '@rp/schema';
import { toMetres } from '@rp/units';
import { LIGHT_LIFT, STRIP_LENGTH } from '../lights/kinds';
import { lampColour, lampGlow, lampIntensity } from '../lights/lampLight';
import { QUALITY_LEVELS } from '../lights/quality';
import { useDragStore, type LightLive } from '../store/dragStore';
import { useLight } from '../store/selectors';
import { selectQuality, useUiStore } from '../store/uiStore';
import { useLightView } from '../store/variants';
import { useCasterStore } from './casterStore';
import { HIGHLIGHT_COLOURS } from './highlight';
import { CAPTURE_HIDE } from './ViewCapture';
import { FIXTURES, fixtureGeometry } from './lampFixtures';
import {
  CONE_VERTICES,
  aimSpot,
  applyLamp,
  disposeShadow,
  makeLampLight,
  writeCone,
} from './lightApply';
import { lampGroups, lampLights } from './lightRegistry';
import { GHOST_RENDER_ORDER, makeGhost, noRaycast, releaseGhost } from './ghost';
import { useSceneInvalidate } from './ShadowCache';

/**
 * An invisible sphere (0.4 m across) that makes a small fixture easy to pick; a strip stretches it
 * to its length. Shared by every lamp.
 */
const PICK_RADIUS = 0.2;
const PICK_GEOMETRY = new SphereGeometry(PICK_RADIUS, 8, 6);

/** The part of a lamp the preview (a slider being dragged) can change. */
function effective(l: LightSource, live: LightLive | undefined) {
  // a strip being stretched keeps its lumens per metre while it moves
  const stretched =
    live?.length !== undefined && live.lumens === undefined
      ? { length: live.length, lumens: (l.lumens * live.length) / lightLength(l) }
      : live?.length !== undefined
        ? { length: live.length }
        : {};
  return {
    ...l,
    ...stretched,
    ...(live?.lumens !== undefined ? { lumens: live.lumens } : {}),
    ...(live?.kelvin !== undefined ? { kelvin: live.kelvin, preset: 'custom' as const } : {}),
    ...(live?.beamAngle !== undefined ? { beamAngle: live.beamAngle } : {}),
  };
}

/** How far along the aim the beam helper reaches, metres. */
const CONE_LENGTH = 1.2;

/**
 * The beam of the selected spot or pendant as a wire cone: apex at the light, rim a circle of the
 * beam's angle, tilted with the aim. The geometry has a fixed vertex count and is rewritten in
 * place when the beam or tilt changes, so it never allocates after it is built.
 */
function BeamCone({
  beam,
  tilt,
  invalidate,
}: {
  beam: number;
  tilt: number;
  invalidate: () => void;
}) {
  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(CONE_VERTICES * 3), 3));
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    const attr = geometry.getAttribute('position') as BufferAttribute;
    writeCone(attr.array as Float32Array, beam, tilt, CONE_LENGTH);
    attr.needsUpdate = true;
    invalidate();
  }, [geometry, beam, tilt, invalidate]);
  return (
    // an overlay: ambient occlusion (quality 3 and up) must not darken it, and a screenshot leaves it out
    <lineSegments
      geometry={geometry}
      frustumCulled={false}
      raycast={() => undefined}
      userData={{ cannotReceiveAO: true, [CAPTURE_HIDE]: true }}
    >
      <lineBasicMaterial color={HIGHLIGHT_COLOURS[1]} transparent opacity={0.8} />
    </lineSegments>
  );
}

/**
 * One lamp in its room's active design (or in no room): `LampBody`. With `ghost` it draws only
 * while the lamp is a compare ghost: the fixture, see-through, with no light, no shadow and no
 * pick target. A lamp of another design is not in the scene at all, so it lights nothing.
 */
export const LampMesh = memo(function LampMesh({ id, ghost = false }: { id: Id; ghost?: boolean }) {
  const view = useLightView(id);
  if (view !== (ghost ? 'ghost' : 'shown')) return null;
  return ghost ? <LampGhost id={id} /> : <LampBody id={id} />;
});

/** A compare ghost's fixture at its stored pose. */
const LampGhost = memo(function LampGhost({ id }: { id: Id }) {
  const stored = useLight(id);
  const invalidate = useSceneInvalidate();
  useEffect(() => {
    invalidate();
    return () => invalidate();
  });
  if (!stored) return null;
  const p = stored.position;
  const stripScale = stored.kind === 'strip' ? toMetres(lightLength(stored)) : 1;
  return (
    <group
      position={[toMetres(p.x), toMetres(p.y), toMetres(p.z)]}
      rotation={[0, ((stored.yaw ?? 0) * Math.PI) / 180, 0]}
    >
      {FIXTURES[stored.kind].map((part, i) => (
        <mesh
          key={i}
          geometry={fixtureGeometry(part)}
          position={part.pos}
          scale={[stripScale, 1, 1]}
          raycast={noRaycast}
          renderOrder={GHOST_RENDER_ORDER}
        >
          <meshStandardMaterial
            ref={(m: MeshStandardMaterial | null) => {
              if (!m) return;
              makeGhost(m);
              return () => releaseGhost(m);
            }}
            color="#d8d4cc"
            roughness={0.6}
          />
        </mesh>
      ))}
    </group>
  );
});

/**
 * One lamp: a small fixture, and the three.js light that goes with its kind. Subscribes to its
 * own lamp only, to its drag preview and to whether it is one of the shadow casters, so editing
 * another lamp does not touch it.
 */
const LampBody = memo(function LampBody({ id }: { id: Id }) {
  const stored = useLight(id);
  const pose = useDragStore((s) => s.lightPoses[id]);
  const live = useDragStore((s) => s.lightLive[id]);
  const casts = useCasterStore((s) => s.ids.has(id));
  const selected = useUiStore((s) => s.selection.kind === 'light' && s.selection.ids.includes(id));
  const quality = useUiStore(selectQuality);
  const invalidate = useSceneInvalidate();
  const redraw = useThree((s) => s.invalidate);
  const kind = stored?.kind;

  const light = useMemo(() => (kind ? makeLampLight(kind) : null), [kind]);
  useEffect(() => {
    if (!light) return;
    lampLights.set(id, light);
    return () => {
      lampLights.delete(id);
      if (!(light instanceof RectAreaLight)) disposeShadow(light);
    };
  }, [id, light]);
  useEffect(
    () => () => {
      lampGroups.delete(id);
    },
    [id],
  );

  const lamp = stored ? effective(stored, live) : null;
  const intensity = lamp ? lampIntensity(lamp) : 0;
  const rgb = lamp ? lampColour(lamp) : null;
  const beam = lamp && hasBeamAngle(lamp.kind) ? lightBeamAngle(lamp) : 0;
  const tilt = lamp && lamp.kind === 'spot' ? lightTilt(lamp) : 0;
  const lengthMm = lamp ? lightLength(lamp) : STRIP_LENGTH;
  const colour = useMemo(
    () => (rgb ? new Color().setRGB(rgb.r, rgb.g, rgb.b, LinearSRGBColorSpace) : null),
    // the three channels stand in for the rgb object, which is new on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rgb?.r, rgb?.g, rgb?.b],
  );

  useLayoutEffect(() => {
    if (!light || !rgb) return;
    applyLamp(light, rgb, intensity, beam, casts, QUALITY_LEVELS[quality], toMetres(lengthMm));
    if (light instanceof SpotLight) aimSpot(light, tilt);
    invalidate();
    // the three channels stand in for the rgb object, which is new on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [light, rgb?.r, rgb?.g, rgb?.b, intensity, beam, tilt, lengthMm, casts, quality, invalidate]);

  if (!stored || !lamp || !light || !colour) return null;
  const p = pose?.position ?? stored.position;
  const yaw = pose ? pose.yaw : stored.yaw;
  const lit = intensity > 0;
  const glow = lit ? lampGlow(lamp.lumens) : 0;
  const stripScale = stored.kind === 'strip' ? toMetres(lengthMm) : 1;
  return (
    <group
      ref={(g) => {
        if (g) lampGroups.set(id, g);
      }}
      position={[toMetres(p.x), toMetres(p.y), toMetres(p.z)]}
      rotation={[0, ((yaw ?? 0) * Math.PI) / 180, 0]}
    >
      {FIXTURES[stored.kind].map((part, i) => (
        <mesh
          key={i}
          geometry={fixtureGeometry(part)}
          position={part.pos}
          scale={[stripScale, 1, 1]}
        >
          <meshStandardMaterial
            color={selected ? HIGHLIGHT_COLOURS[1] : '#d8d4cc'}
            roughness={0.6}
            emissive={part.glow ? colour : '#000000'}
            emissiveIntensity={part.glow ? glow : 0}
          />
        </mesh>
      ))}
      <mesh
        visible={false}
        geometry={PICK_GEOMETRY}
        position={[0, toMetres(LIGHT_LIFT[stored.kind]) * 0.93, 0]}
        scale={[stored.kind === 'strip' ? toMetres(lengthMm) / (2 * PICK_RADIUS) : 1, 1, 1]}
      />
      <group position={[0, toMetres(LIGHT_LIFT[stored.kind]), 0]}>
        {light instanceof RectAreaLight ? (
          <primitive object={light} rotation={[-Math.PI / 2, 0, 0]} />
        ) : light instanceof SpotLight ? (
          <>
            <primitive object={light} />
            <primitive object={light.target} />
            {selected && <BeamCone beam={beam} tilt={tilt} invalidate={redraw} />}
          </>
        ) : (
          <primitive object={light} />
        )}
      </group>
    </group>
  );
});
