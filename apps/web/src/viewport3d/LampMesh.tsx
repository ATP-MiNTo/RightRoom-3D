import { useThree } from '@react-three/fiber';
import { memo, useEffect, useLayoutEffect, useMemo } from 'react';
import { Color, LinearSRGBColorSpace, PointLight, RectAreaLight, SpotLight } from 'three';
import {
  hasBeamAngle,
  lightBeamAngle,
  type Id,
  type LightKind,
  type LightSource,
} from '@rp/schema';
import { toMetres } from '@rp/units';
import { LIGHT_LIFT, STRIP_LENGTH, STRIP_WIDTH } from '../lights/kinds';
import { lampColour, lampIntensity } from '../lights/lampLight';
import { QUALITY_LEVELS } from '../lights/quality';
import { useDragStore, type LightLive } from '../store/dragStore';
import { useLight } from '../store/selectors';
import { useUiStore } from '../store/uiStore';
import { useCasterStore } from './casterStore';
import { HIGHLIGHT_COLOURS } from './highlight';
import { FIXTURES, fixtureGeometry } from './lampFixtures';
import { applyLamp, disposeShadow } from './lightApply';
import { lampLights } from './lightRegistry';

type LampLight = PointLight | SpotLight | RectAreaLight;

function makeLight(kind: LightKind): LampLight {
  if (kind === 'strip')
    return new RectAreaLight(0xffffff, 1, toMetres(STRIP_LENGTH), toMetres(STRIP_WIDTH));
  if (kind === 'spot' || kind === 'pendant') {
    const l = new SpotLight(0xffffff, 1, 0, Math.PI / 4, 0.3, 2);
    l.shadow.bias = -0.0005;
    l.shadow.normalBias = 0.02;
    l.shadow.camera.near = 0.1;
    l.shadow.camera.far = 30;
    return l;
  }
  const l = new PointLight(0xffffff, 1, 0, 2);
  l.shadow.bias = -0.001;
  l.shadow.normalBias = 0.02;
  l.shadow.camera.near = 0.1;
  l.shadow.camera.far = 30;
  return l;
}

/** The part of a lamp the preview (a slider being dragged) can change. */
function effective(l: LightSource, live: LightLive | undefined) {
  return {
    ...l,
    ...(live?.brightness !== undefined ? { brightness: live.brightness } : {}),
    ...(live?.kelvin !== undefined ? { kelvin: live.kelvin, preset: 'custom' as const } : {}),
    ...(live?.beamAngle !== undefined ? { beamAngle: live.beamAngle } : {}),
  };
}

/**
 * One lamp: a small fixture, and the three.js light that goes with its kind. Subscribes to its
 * own lamp only, to its drag preview and to whether it is one of the shadow casters, so editing
 * another lamp does not touch it.
 */
export const LampMesh = memo(function LampMesh({ id }: { id: Id }) {
  const stored = useLight(id);
  const pose = useDragStore((s) => s.lightPoses[id]);
  const live = useDragStore((s) => s.lightLive[id]);
  const casts = useCasterStore((s) => s.ids.has(id));
  const selected = useUiStore((s) => s.selection.kind === 'light' && s.selection.ids.includes(id));
  const quality = useUiStore((s) => s.quality);
  const invalidate = useThree((s) => s.invalidate);
  const kind = stored?.kind;

  const light = useMemo(() => (kind ? makeLight(kind) : null), [kind]);
  useEffect(() => {
    if (!light) return;
    lampLights.set(id, light);
    return () => {
      lampLights.delete(id);
      if (!(light instanceof RectAreaLight)) disposeShadow(light);
    };
  }, [id, light]);

  const lamp = stored ? effective(stored, live) : null;
  const intensity = lamp ? lampIntensity(lamp) : 0;
  const rgb = lamp ? lampColour(lamp) : null;
  const beam = lamp && hasBeamAngle(lamp.kind) ? lightBeamAngle(lamp) : 0;
  const colour = useMemo(
    () => (rgb ? new Color().setRGB(rgb.r, rgb.g, rgb.b, LinearSRGBColorSpace) : null),
    // the three channels stand in for the rgb object, which is new on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rgb?.r, rgb?.g, rgb?.b],
  );

  useLayoutEffect(() => {
    if (!light || !rgb) return;
    applyLamp(light, rgb, intensity, beam, casts, QUALITY_LEVELS[quality]);
    invalidate();
    // the three channels stand in for the rgb object, which is new on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [light, rgb?.r, rgb?.g, rgb?.b, intensity, beam, casts, quality, invalidate]);

  if (!stored || !lamp || !light || !colour) return null;
  const p = pose?.position ?? stored.position;
  const yaw = pose ? pose.yaw : stored.yaw;
  const lit = intensity > 0;
  const glow = lit ? 0.5 + 1.5 * lamp.brightness : 0;
  return (
    <group
      position={[toMetres(p.x), toMetres(p.y), toMetres(p.z)]}
      rotation={[0, ((yaw ?? 0) * Math.PI) / 180, 0]}
    >
      {FIXTURES[stored.kind].map((part, i) => (
        <mesh
          key={i}
          geometry={fixtureGeometry(part)}
          position={part.pos}
          raycast={() => undefined}
        >
          <meshStandardMaterial
            color={selected ? HIGHLIGHT_COLOURS[1] : '#d8d4cc'}
            roughness={0.6}
            emissive={part.glow ? colour : '#000000'}
            emissiveIntensity={part.glow ? glow : 0}
          />
        </mesh>
      ))}
      <group position={[0, toMetres(LIGHT_LIFT[stored.kind]), 0]}>
        {light instanceof RectAreaLight ? (
          <primitive object={light} rotation={[-Math.PI / 2, 0, 0]} />
        ) : light instanceof SpotLight ? (
          <>
            <primitive object={light} />
            <primitive object={light.target} position={[0, -1, 0]} />
          </>
        ) : (
          <primitive object={light} />
        )}
      </group>
    </group>
  );
});
