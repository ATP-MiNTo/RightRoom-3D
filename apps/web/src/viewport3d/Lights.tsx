import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DirectionalLight } from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import type { SkyOpening } from '@rp/geometry';
import type { Id } from '@rp/schema';
import { toMetres } from '@rp/units';
import {
  chooseCasters,
  chooseSkyOpenings,
  sameSet,
  skyCap,
  type CasterCandidate,
} from '../lights/casters';
import { LIGHT_LIFT } from '../lights/kinds';
import { lampIntensity } from '../lights/lampLight';
import { QUALITY_LEVELS } from '../lights/quality';
import {
  projectBounds,
  shadowFit,
  skyOpeningIntensity,
  skyRig,
  type Bounds,
  type DirectionalRig,
  type SkyLevel,
  type SkyRig,
} from '../lights/rig';
import { skyOpeningsOf } from '../lights/skyOpenings';
import { useProjectStore } from '../store/projectStore';
import { useEnvLight, useLightIds } from '../store/selectors';
import { useUiStore } from '../store/uiStore';
import { useCasterStore } from './casterStore';
import { LampMesh } from './LampMesh';
import {
  applyDirectional,
  applyShadowType,
  applySky,
  disposeShadow,
  makeSkyLight,
  setShadowBias,
  SUN_SHADOW_BIAS,
  SUN_SHADOW_NORMAL_BIAS,
} from './lightApply';
import { sceneProbe, skyLights, skySpots } from './lightRegistry';

// The area-light shader tables are needed once, before the first RectAreaLight renders.
RectAreaLightUniformsLib.init();

/**
 * The sky for the current project: its site, mood, time (with the slider preview applied) and
 * whether the environment light is on.
 */
export function useSkyRig(): SkyRig {
  const site = useProjectStore((s) => s.project.site);
  const mood = useProjectStore((s) => s.project.environment.mood);
  const envLight = useEnvLight();
  const preview = useUiStore((s) => s.previewDateTime);
  return useMemo(
    () => skyRig(site, mood, preview ?? site.dateTime, envLight),
    [site, mood, preview, envLight],
  );
}

/** The exterior windows of the project; the same array until walls, nodes or openings change. */
const useSkyOpenings = (): readonly SkyOpening[] =>
  useProjectStore((s) => skyOpeningsOf(s.project));

/** The box the shadow cameras must cover, as a string so only a real change re-renders. */
function useBounds(): Bounds {
  const key = useProjectStore((s) => {
    const b = projectBounds(s.project);
    return `${b.minX},${b.maxX},${b.minZ},${b.maxZ},${b.top}`;
  });
  return useMemo(() => {
    const [minX, maxX, minZ, maxZ, top] = key.split(',').map(Number) as [
      number,
      number,
      number,
      number,
      number,
    ];
    return { minX, maxX, minZ, maxZ, top };
  }, [key]);
}

/**
 * The sun or the moon: one directional light, with a shadow camera fitted to the project's
 * bounds so light reaches the floor only through the real window holes. Off (not in the render)
 * while it contributes nothing.
 */
function Directional({
  slot,
  rig,
  bounds,
}: {
  slot: 'sun' | 'moon';
  rig: DirectionalRig;
  bounds: Bounds;
}) {
  const light = useMemo(() => {
    const l = new DirectionalLight(0xffffff, 0);
    setShadowBias(l, SUN_SHADOW_BIAS, SUN_SHADOW_NORMAL_BIAS);
    return l;
  }, []);
  const quality = useUiStore((s) => s.quality);
  const invalidate = useThree((s) => s.invalidate);
  const fit = useMemo(() => shadowFit(bounds, rig.dir), [bounds, rig.dir.x, rig.dir.y, rig.dir.z]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    skyLights[slot] = light;
    return () => {
      skyLights[slot] = null;
      disposeShadow(light);
    };
  }, [slot, light]);

  useLayoutEffect(() => {
    applyDirectional(light, rig, QUALITY_LEVELS[quality], fit);
    invalidate();
  }, [light, rig, quality, fit, invalidate]);

  return (
    <>
      <primitive object={light} />
      <primitive object={light.target} />
    </>
  );
}

/** Applies the quality level's shadow filter; switching it needs the materials to recompile. */
function ShadowQuality() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const quality = useUiStore((s) => s.quality);
  useLayoutEffect(() => {
    applyShadowType(gl, scene, QUALITY_LEVELS[quality].shadowType);
    invalidate();
  }, [gl, scene, quality, invalidate]);
  return null;
}

/**
 * Chooses which lights cast shadows and publishes the choice. The sun and moon come first. The
 * window lights come next, the ones nearest the orbit target, up to `skyCap`. The lamps get what
 * is left of the quality level's cap, by strength over squared distance to the orbit target. It
 * runs when the lamps, the windows, the quality or the number of sun and moon casters change, and
 * when the camera stops moving; a tie keeps the previous choice.
 */
function CasterSelector({ sunMoon, skyOn }: { sunMoon: number; skyOn: boolean }) {
  const lights = useProjectStore((s) => s.project.lights);
  const openings = useSkyOpenings();
  const quality = useUiStore((s) => s.quality);
  const controls = useThree((s) => s.controls) as {
    target: { x: number; y: number; z: number };
  } | null;
  const invalidate = useThree((s) => s.invalidate);
  const [moved, setMoved] = useState(0);
  const previous = useRef<ReadonlySet<Id>>(new Set());
  const previousSky = useRef<ReadonlySet<Id>>(new Set());

  useEffect(() => {
    const c = controls as unknown as EventTarget | null;
    if (!c) return;
    const onEnd = () => setMoved((n) => n + 1);
    c.addEventListener('end', onEnd);
    return () => c.removeEventListener('end', onEnd);
  }, [controls]);

  useEffect(() => {
    const target = controls?.target ?? { x: 0, y: 0, z: 0 };
    const casters = QUALITY_LEVELS[quality].casters;
    const nextSky = skyOn
      ? chooseSkyOpenings(openings, target, skyCap(casters, sunMoon), previousSky.current)
      : new Set<Id>();
    const candidates: CasterCandidate[] = [];
    for (const l of Object.values(lights)) {
      const strength = lampIntensity(l);
      // an LED strip is an area light, which cannot cast shadows
      if (strength <= 0 || l.kind === 'strip') continue;
      candidates.push({
        id: l.id,
        strength,
        x: toMetres(l.position.x),
        y: toMetres(l.position.y + LIGHT_LIFT[l.kind]),
        z: toMetres(l.position.z),
      });
    }
    const next = chooseCasters(
      candidates,
      target,
      casters - sunMoon - nextSky.size,
      previous.current,
    );
    const lampsSame = sameSet(next, previous.current);
    const skySame = sameSet(nextSky, previousSky.current);
    if (lampsSame && skySame) return;
    previous.current = next;
    previousSky.current = nextSky;
    useCasterStore.setState({ ids: next, sky: nextSky });
    invalidate();
  }, [lights, openings, skyOn, quality, sunMoon, controls, moved, invalidate]);
  return null;
}

/**
 * The sky light of one exterior window: a shadow-casting spot at the opening's centre, just
 * inside the wall's outer face, aimed into the room. Its shadow map is what keeps the light out
 * of the other rooms.
 */
function SkyOpeningLight({ opening, sky }: { opening: SkyOpening; sky: SkyLevel }) {
  const { id, width, height, opacity } = opening;
  const light = useMemo(() => makeSkyLight(), []);
  const quality = useUiStore((s) => s.quality);
  const invalidate = useThree((s) => s.invalidate);
  const intensity = skyOpeningIntensity(sky.level, width, height, opacity);
  const { r, g, b } = sky.colour;

  useEffect(() => {
    skySpots.set(id, light);
    return () => {
      skySpots.delete(id);
      disposeShadow(light);
    };
  }, [id, light]);

  useLayoutEffect(() => {
    applySky(light, { r, g, b }, intensity, QUALITY_LEVELS[quality]);
    invalidate();
  }, [light, r, g, b, intensity, quality, invalidate]);

  return (
    <group position={[toMetres(opening.x), toMetres(opening.z), toMetres(opening.y)]}>
      <primitive object={light} />
      <primitive object={light.target} position={[opening.nx, 0, opening.ny]} />
    </group>
  );
}

/** The window lights the caster selector chose, in the order of the opening list. */
function SkyLights({ sky }: { sky: SkyLevel }) {
  const chosen = useCasterStore((s) => s.sky);
  const openings = useSkyOpenings();
  const shown = useMemo(() => openings.filter((o) => chosen.has(o.id)), [openings, chosen]);
  return (
    <>
      {shown.map((o) => (
        <SkyOpeningLight key={o.id} opening={o} sky={sky} />
      ))}
    </>
  );
}

/** Hands the live render state to the test hook (a plain reference, nothing renders from it). */
function ProbeBridge() {
  const get = useThree((s) => s.get);
  useEffect(() => {
    sceneProbe.get = get;
    return () => {
      if (sceneProbe.get === get) sceneProbe.get = null;
    };
  }, [get]);
  return null;
}

/**
 * Every light in the scene: the hemisphere ambient (the fixed baseline while the environment light
 * is off, none while it is on), the sun and moon from the project's site and time and the sky
 * light of each exterior window (both only while it is on), and one light per lamp.
 */
export function Lights() {
  const rig = useSkyRig();
  const bounds = useBounds();
  const ids = useLightIds();

  return (
    <>
      <hemisphereLight
        ref={(h) => {
          skyLights.hemi = h;
        }}
        args={['#ffffff', '#8a8378', 1]}
        intensity={rig.ambient}
      />
      <Directional slot="sun" rig={rig.sun} bounds={bounds} />
      <Directional slot="moon" rig={rig.moon} bounds={bounds} />
      {ids.map((id) => (
        <LampMesh key={id} id={id} />
      ))}
      <SkyLights sky={rig.sky} />
      <CasterSelector
        sunMoon={(rig.sun.active ? 1 : 0) + (rig.moon.active ? 1 : 0)}
        skyOn={rig.sky.level > 0}
      />
      <ShadowQuality />
      <ProbeBridge />
    </>
  );
}
