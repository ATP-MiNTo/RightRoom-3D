import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DirectionalLight } from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import type { Id } from '@rp/schema';
import { toMetres } from '@rp/units';
import { chooseCasters, sameSet, type CasterCandidate } from '../lights/casters';
import { LIGHT_LIFT } from '../lights/kinds';
import { lampIntensity } from '../lights/lampLight';
import { QUALITY_LEVELS } from '../lights/quality';
import {
  projectBounds,
  shadowFit,
  skyRig,
  type Bounds,
  type DirectionalRig,
  type SkyRig,
} from '../lights/rig';
import { useProjectStore } from '../store/projectStore';
import { useLightIds } from '../store/selectors';
import { useUiStore } from '../store/uiStore';
import { useCasterStore } from './casterStore';
import { LampMesh } from './LampMesh';
import { applyDirectional, applyShadowType, disposeShadow } from './lightApply';
import { sceneProbe, skyLights } from './lightRegistry';

// The area-light shader tables are needed once, before the first RectAreaLight renders.
RectAreaLightUniformsLib.init();

/** The sky for the current project: its site, mood and time, with the slider preview applied. */
export function useSkyRig(): SkyRig {
  const site = useProjectStore((s) => s.project.site);
  const mood = useProjectStore((s) => s.project.environment.mood);
  const preview = useUiStore((s) => s.previewDateTime);
  return useMemo(() => skyRig(site, mood, preview ?? site.dateTime), [site, mood, preview]);
}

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
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.03;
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
 * Chooses which lamps cast shadows, by strength over squared distance to the orbit target, and
 * publishes the choice. It runs when the lamps, the quality or the number of sky casters change,
 * and when the camera stops moving; a tie keeps the previous choice.
 */
function CasterSelector({ skyCasters }: { skyCasters: number }) {
  const lights = useProjectStore((s) => s.project.lights);
  const quality = useUiStore((s) => s.quality);
  const controls = useThree((s) => s.controls) as {
    target: { x: number; y: number; z: number };
  } | null;
  const invalidate = useThree((s) => s.invalidate);
  const [moved, setMoved] = useState(0);
  const previous = useRef<ReadonlySet<Id>>(new Set());

  useEffect(() => {
    const c = controls as unknown as EventTarget | null;
    if (!c) return;
    const onEnd = () => setMoved((n) => n + 1);
    c.addEventListener('end', onEnd);
    return () => c.removeEventListener('end', onEnd);
  }, [controls]);

  useEffect(() => {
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
    const cap = QUALITY_LEVELS[quality].casters - skyCasters;
    const next = chooseCasters(
      candidates,
      controls?.target ?? { x: 0, y: 0, z: 0 },
      cap,
      previous.current,
    );
    if (sameSet(next, previous.current)) return;
    previous.current = next;
    useCasterStore.setState({ ids: next });
    invalidate();
  }, [lights, quality, skyCasters, controls, moved, invalidate]);
  return null;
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
 * Every light in the scene: the hemisphere ambient (scaled by the mood), the sun and moon from
 * the project's site and time, and one light per lamp.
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
      <CasterSelector skyCasters={(rig.sun.active ? 1 : 0) + (rig.moon.active ? 1 : 0)} />
      <ShadowQuality />
      <ProbeBridge />
    </>
  );
}
