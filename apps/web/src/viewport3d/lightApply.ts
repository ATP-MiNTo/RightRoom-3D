import {
  BasicShadowMap,
  LinearSRGBColorSpace,
  PCFShadowMap,
  RectAreaLight,
  SpotLight,
  type DirectionalLight,
  type PointLight,
  type Material,
  type Mesh,
  type Object3D,
  type WebGLRenderer,
} from 'three';
import type { Rgb } from '@rp/geometry';
import { LAMP_SHADOW_MAX, type QualitySpec } from '../lights/quality';
import type { DirectionalRig, ShadowFit } from '../lights/rig';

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
  cam.left = -fit.half;
  cam.right = fit.half;
  cam.top = fit.half;
  cam.bottom = -fit.half;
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
): void {
  light.color.setRGB(colour.r, colour.g, colour.b, LinearSRGBColorSpace);
  light.intensity = intensity;
  light.visible = intensity > 0;
  if (light instanceof RectAreaLight) return;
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
