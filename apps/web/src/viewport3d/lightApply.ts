import {
  BasicShadowMap,
  LinearSRGBColorSpace,
  PCFShadowMap,
  PointLight,
  RectAreaLight,
  SpotLight,
  type DirectionalLight,
  type Material,
  type Mesh,
  type Object3D,
  type WebGLRenderer,
} from 'three';
import type { Rgb } from '@rp/geometry';
import type { LightKind } from '@rp/schema';
import { toMetres } from '@rp/units';
import { STRIP_LENGTH, STRIP_WIDTH } from '../lights/kinds';
import { LAMP_SHADOW_MAX, type QualitySpec } from '../lights/quality';
import type { DirectionalRig, ShadowFit } from '../lights/rig';

export type LampLight = PointLight | SpotLight | RectAreaLight;

/**
 * Shadow biases per light type. `bias` is the depth offset and `normalBias` shifts the lookup
 * along the surface normal, in metres. Both detach a shadow from its caster's base. A normal bias
 * slides the lookup along the floor by `normalBias / tan(elevation)`, which grows as the light
 * gets low. A depth bias on a perspective shadow map (spot and point lamps, the window sky spots)
 * is a fixed step in a hyperbolic depth, worth about `bias * distance^2 / near` metres of world
 * space: a bias of -0.0003 left a 25 mm lit gap at a box three metres from a window. So the lamps
 * use none: the floor does not cast, and objects, walls and ceilings are closed, one-sided solids
 * whose back faces fill the shadow map, so a lit surface sits well in front of its stored depth
 * and shows no acne. The sun needs only a 1 mm normal bias. The window spots keep a little of
 * each because they graze the window's own reveals and trim, which acne would otherwise hatch;
 * the sky spot sits only `SKY_INSET` (10 mm) inside the exterior face, so its normal bias must stay
 * well below that.
 */
export const SUN_SHADOW_BIAS = 0;
export const SUN_SHADOW_NORMAL_BIAS = 0.001;
export const SPOT_SHADOW_BIAS = 0;
export const SPOT_SHADOW_NORMAL_BIAS = 0;
export const POINT_SHADOW_BIAS = 0;
export const POINT_SHADOW_NORMAL_BIAS = 0;
export const SKY_SHADOW_BIAS = -0.00005;
export const SKY_SHADOW_NORMAL_BIAS = 0.002;

/** Sets a light's shadow biases. */
export function setShadowBias(
  light: DirectionalLight | PointLight | SpotLight,
  bias: number,
  normalBias: number,
): void {
  light.shadow.bias = bias;
  light.shadow.normalBias = normalBias;
}

/**
 * The three.js light for a lamp kind: an area light for a strip, a spot for a spot and a pendant,
 * a point light for the rest. Every one sits at the origin of the lamp's own space.
 */
export function makeLampLight(kind: LightKind): LampLight {
  if (kind === 'strip')
    return new RectAreaLight(0xffffff, 1, toMetres(STRIP_LENGTH), toMetres(STRIP_WIDTH));
  if (kind === 'spot' || kind === 'pendant') {
    const l = new SpotLight(0xffffff, 1, 0, Math.PI / 4, 0.3, 2);
    // three starts a spot at (0, 1, 0); the light must sit exactly at the lamp's anchor, or it
    // ends up a metre up, above the ceiling, whose shadow then blacks out the whole beam
    l.position.set(0, 0, 0);
    setShadowBias(l, SPOT_SHADOW_BIAS, SPOT_SHADOW_NORMAL_BIAS);
    l.shadow.camera.near = 0.1;
    l.shadow.camera.far = 30;
    return l;
  }
  const l = new PointLight(0xffffff, 1, 0, 2);
  setShadowBias(l, POINT_SHADOW_BIAS, POINT_SHADOW_NORMAL_BIAS);
  l.shadow.camera.near = 0.1;
  l.shadow.camera.far = 30;
  return l;
}

/** Full cone angle of a window's sky light, degrees. */
const SKY_CONE_DEG = 120;

/**
 * The sky light of one window: a wide, soft spot at the opening, aimed into the room. It casts a
 * shadow, so the walls and ceiling confine it to the room behind the window.
 */
export function makeSkyLight(): SpotLight {
  const l = new SpotLight(0xffffff, 0, 0, ((SKY_CONE_DEG / 2) * Math.PI) / 180, 0.5, 1);
  l.position.set(0, 0, 0);
  setShadowBias(l, SKY_SHADOW_BIAS, SKY_SHADOW_NORMAL_BIAS);
  // the light sits in the wall's own thickness, so geometry very close to it must still cast
  l.shadow.camera.near = 0.05;
  l.shadow.camera.far = 30;
  return l;
}

/** Writes a window's sky colour, intensity and shadow settings into its light. */
export function applySky(
  light: SpotLight,
  colour: Rgb,
  intensity: number,
  spec: QualitySpec,
): void {
  light.color.setRGB(colour.r, colour.g, colour.b, LinearSRGBColorSpace);
  light.intensity = intensity;
  light.visible = intensity > 0;
  light.castShadow = light.visible;
  setShadowSize(light, Math.min(spec.shadowMap, LAMP_SHADOW_MAX));
  light.shadow.radius = spec.radius;
}

/** Gives a light's shadow map a size, discarding the old map when the size changed. */
function setShadowSize(light: DirectionalLight | PointLight | SpotLight, size: number): void {
  if (light.shadow.mapSize.x === size) return;
  light.shadow.mapSize.set(size, size);
  light.shadow.map?.dispose();
  light.shadow.map = null;
}

/** Writes the sky rig, the quality level and the fitted shadow camera into a directional light. */
export function applyDirectional(
  light: DirectionalLight,
  rig: DirectionalRig,
  spec: QualitySpec,
  fit: ShadowFit,
): void {
  light.color.setRGB(rig.colour.r, rig.colour.g, rig.colour.b, LinearSRGBColorSpace);
  light.intensity = rig.intensity;
  light.visible = rig.active;
  light.castShadow = rig.active;
  setShadowSize(light, spec.shadowMap);
  light.shadow.radius = spec.radius;
  light.position.set(...fit.position);
  light.target.position.set(...fit.target);
  light.target.updateMatrixWorld();
  const cam = light.shadow.camera;
  cam.left = fit.left;
  cam.right = fit.right;
  cam.top = fit.top;
  cam.bottom = fit.bottom;
  cam.near = fit.near;
  cam.far = fit.far;
  cam.updateProjectionMatrix();
}

/** Releases a light's shadow map. */
export function disposeShadow(light: DirectionalLight | PointLight | SpotLight): void {
  light.shadow.map?.dispose();
}

/** Writes a lamp's colour, strength, cone and shadow settings into its three.js light. */
export function applyLamp(
  light: PointLight | SpotLight | RectAreaLight,
  colour: Rgb,
  intensity: number,
  beamDeg: number,
  casts: boolean,
  spec: QualitySpec,
  lengthM = 1,
): void {
  light.color.setRGB(colour.r, colour.g, colour.b, LinearSRGBColorSpace);
  light.intensity = intensity;
  light.visible = intensity > 0;
  if (light instanceof RectAreaLight) {
    // an LED strip's length is the area light's width; it is resized in place, nothing to rebuild
    light.width = lengthM;
    return;
  }
  if (light instanceof SpotLight) light.angle = ((beamDeg / 2) * Math.PI) / 180;
  light.castShadow = casts && light.visible;
  setShadowSize(light, Math.min(spec.shadowMap, LAMP_SHADOW_MAX));
  light.shadow.radius = spec.radius;
}

/** Switches the renderer's shadow filter, recompiling the materials when it changed. */
export function applyShadowType(
  gl: WebGLRenderer,
  scene: Object3D,
  type: QualitySpec['shadowType'],
): void {
  const next = type === 'basic' ? BasicShadowMap : PCFShadowMap;
  gl.shadowMap.enabled = true;
  if (gl.shadowMap.type === next) return;
  gl.shadowMap.type = next;
  scene.traverse((o) => {
    const m = (o as Mesh).material as Material | Material[] | undefined;
    if (Array.isArray(m)) for (const x of m) x.needsUpdate = true;
    else if (m) m.needsUpdate = true;
  });
}

/** Points a spot's target from its tilt: straight down at 0, towards the lamp's front (+z) as it grows. */
export function aimSpot(light: SpotLight, tiltDeg: number): void {
  const t = (tiltDeg * Math.PI) / 180;
  light.target.position.set(0, -Math.cos(t), Math.sin(t));
}

/** Rim segments and spokes of the beam helper; its vertex count is fixed so it is rewritten in place. */
const CONE_SEGMENTS = 24;
const CONE_SPOKES = 4;
export const CONE_VERTICES = (CONE_SEGMENTS + CONE_SPOKES) * 2;

/**
 * Writes the beam helper's line segments into `out` (3 floats per vertex, `CONE_VERTICES` of
 * them), in the lamp's local space: the apex at the light, the rim a circle of the beam's angle
 * `lengthM` along the aim (tilted `tiltDeg` from straight down towards +z).
 */
export function writeCone(
  out: Float32Array,
  beamDeg: number,
  tiltDeg: number,
  lengthM: number,
): void {
  const half = (beamDeg * Math.PI) / 360;
  const t = (tiltDeg * Math.PI) / 180;
  const radius = lengthM * Math.tan(half);
  // aim a = (0, -cos t, sin t); the rim plane is spanned by u = (1, 0, 0) and v = (0, sin t, cos t)
  const ax = 0;
  const ay = -Math.cos(t) * lengthM;
  const az = Math.sin(t) * lengthM;
  const rim = (k: number, o: number): void => {
    const phi = (k / CONE_SEGMENTS) * Math.PI * 2;
    const c = Math.cos(phi) * radius;
    const s = Math.sin(phi) * radius;
    out[o] = ax + c;
    out[o + 1] = ay + s * Math.sin(t);
    out[o + 2] = az + s * Math.cos(t);
  };
  let o = 0;
  for (let k = 0; k < CONE_SEGMENTS; k++) {
    rim(k, o);
    rim(k + 1, o + 3);
    o += 6;
  }
  for (let k = 0; k < CONE_SPOKES; k++) {
    out[o] = 0;
    out[o + 1] = 0;
    out[o + 2] = 0;
    rim((k * CONE_SEGMENTS) / CONE_SPOKES, o + 3);
    o += 6;
  }
}
