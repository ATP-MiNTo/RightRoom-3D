import {
  BasicShadowMap,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PointLight,
  RectAreaLight,
  Scene,
  SpotLight,
  type WebGLRenderer,
} from 'three';
import { describe, expect, it } from 'vitest';
import { LAMP_SHADOW_MAX, QUALITY_LEVELS } from '../lights/quality';
import { shadowFit, type DirectionalRig } from '../lights/rig';
import { FIXTURES, fixtureGeometry } from './lampFixtures';
import { applyDirectional, applyLamp, applyShadowType, disposeShadow } from './lightApply';

const WHITE = { r: 1, g: 1, b: 1 };

describe('applyLamp', () => {
  it('writes colour and intensity, and shows the light only while it is strong enough', () => {
    const l = new PointLight();
    applyLamp(l, { r: 1, g: 0.5, b: 0.25 }, 3, 0, false, QUALITY_LEVELS[3]);
    expect(l.intensity).toBe(3);
    expect(l.visible).toBe(true);
    expect([l.color.r, l.color.g, l.color.b]).toEqual([1, 0.5, 0.25]);
    applyLamp(l, WHITE, 0, 0, true, QUALITY_LEVELS[3]);
    expect(l.visible).toBe(false);
    // a light that is off cannot cast, whatever was asked
    expect(l.castShadow).toBe(false);
  });

  it('casts only when asked and lit', () => {
    const l = new PointLight();
    applyLamp(l, WHITE, 2, 0, true, QUALITY_LEVELS[3]);
    expect(l.castShadow).toBe(true);
    applyLamp(l, WHITE, 2, 0, false, QUALITY_LEVELS[3]);
    expect(l.castShadow).toBe(false);
  });

  it('caps a lamp shadow map below the sun map and follows the level', () => {
    const l = new PointLight();
    applyLamp(l, WHITE, 1, 0, true, QUALITY_LEVELS[1]);
    expect(l.shadow.mapSize.x).toBe(512);
    applyLamp(l, WHITE, 1, 0, true, QUALITY_LEVELS[5]);
    expect(l.shadow.mapSize.x).toBe(LAMP_SHADOW_MAX);
    expect(l.shadow.radius).toBe(QUALITY_LEVELS[5].radius);
  });

  it('discards the old map when the size changes', () => {
    const l = new PointLight();
    l.shadow.map = { dispose: () => (disposed = true) } as never;
    let disposed = false;
    applyLamp(l, WHITE, 1, 0, true, QUALITY_LEVELS[2]);
    expect(disposed).toBe(true);
    expect(l.shadow.map).toBeNull();
  });

  it('sets the cone of a spot to half the beam angle', () => {
    const s = new SpotLight();
    applyLamp(s, WHITE, 5, 60, true, QUALITY_LEVELS[3]);
    expect(s.angle).toBeCloseTo(Math.PI / 6, 12);
  });

  it('leaves an area light without shadows', () => {
    const r = new RectAreaLight();
    applyLamp(r, WHITE, 10, 0, true, QUALITY_LEVELS[3]);
    expect(r.intensity).toBe(10);
    expect('castShadow' in r && (r as unknown as { castShadow: boolean }).castShadow).toBeFalsy();
  });
});

describe('applyDirectional', () => {
  const rig: DirectionalRig = {
    active: true,
    dir: { x: 0, y: 1, z: 0 },
    colour: { r: 1, g: 0.8, b: 0.6 },
    intensity: 2.5,
  };
  const fit = shadowFit({ minX: 0, maxX: 6000, minZ: 0, maxZ: 4000, top: 3000 }, rig.dir);

  it('lights and casts while active, with the camera fitted to the project', () => {
    const l = new DirectionalLight();
    applyDirectional(l, rig, QUALITY_LEVELS[3], fit);
    expect(l.visible).toBe(true);
    expect(l.castShadow).toBe(true);
    expect(l.intensity).toBe(2.5);
    expect(l.shadow.mapSize.x).toBe(2048);
    const cam = l.shadow.camera;
    expect(cam.right).toBe(fit.half);
    expect(cam.left).toBe(-fit.half);
    expect(cam.near).toBe(fit.near);
    expect(cam.far).toBe(fit.far);
    expect(l.position.toArray()).toEqual(fit.position);
    expect(l.target.position.toArray()).toEqual(fit.target);
  });

  it('is invisible and casts nothing while inactive', () => {
    const l = new DirectionalLight();
    applyDirectional(l, { ...rig, active: false, intensity: 0 }, QUALITY_LEVELS[3], fit);
    expect(l.visible).toBe(false);
    expect(l.castShadow).toBe(false);
  });

  it('follows the quality level for the map size', () => {
    const l = new DirectionalLight();
    applyDirectional(l, rig, QUALITY_LEVELS[5], fit);
    expect(l.shadow.mapSize.x).toBe(4096);
    applyDirectional(l, rig, QUALITY_LEVELS[1], fit);
    expect(l.shadow.mapSize.x).toBe(512);
  });

  it('releases a shadow map', () => {
    const l = new DirectionalLight();
    let n = 0;
    l.shadow.map = { dispose: () => n++ } as never;
    disposeShadow(l);
    expect(n).toBe(1);
  });
});

describe('applyShadowType', () => {
  const renderer = () => ({ shadowMap: { enabled: false, type: PCFShadowMap } }) as WebGLRenderer;

  it('switches the filter and marks every material for recompiling', () => {
    const gl = renderer();
    const scene = new Scene();
    const m = new MeshStandardMaterial();
    const v0 = m.version;
    scene.add(new Mesh(undefined, m));
    applyShadowType(gl, scene, 'basic');
    expect(gl.shadowMap.type).toBe(BasicShadowMap);
    expect(gl.shadowMap.enabled).toBe(true);
    expect(m.version).toBe(v0 + 1);
  });

  it('leaves the materials alone when the filter is unchanged', () => {
    const gl = renderer();
    const scene = new Scene();
    const m = new MeshStandardMaterial();
    const v0 = m.version;
    scene.add(new Mesh(undefined, m));
    applyShadowType(gl, scene, 'pcf');
    expect(m.version).toBe(v0);
    expect(gl.shadowMap.type).toBe(PCFShadowMap);
  });

  it('handles a mesh with several materials', () => {
    const gl = renderer();
    const scene = new Scene();
    const a = new MeshStandardMaterial();
    const b = new MeshStandardMaterial();
    scene.add(new Mesh(undefined, [a, b]));
    applyShadowType(gl, scene, 'basic');
    expect([a.version, b.version]).toEqual([1, 1]);
  });
});

describe('lamp fixtures', () => {
  it('draws every kind, each with exactly one glowing part', () => {
    for (const [kind, parts] of Object.entries(FIXTURES)) {
      expect(parts.length, kind).toBeGreaterThan(0);
      expect(parts.filter((p) => p.glow).length, kind).toBe(1);
    }
  });

  it('shares one geometry between parts of the same shape', () => {
    const a = fixtureGeometry({ geo: 'box', size: [1, 2, 3], pos: [0, 0, 0] });
    const b = fixtureGeometry({ geo: 'box', size: [1, 2, 3], pos: [5, 5, 5] });
    expect(a).toBe(b);
    expect(fixtureGeometry({ geo: 'sphere', size: [0.1], pos: [0, 0, 0] })).not.toBe(a);
    expect(fixtureGeometry({ geo: 'cylinder', size: [0.1, 0.2], pos: [0, 0, 0] }).type).toBe(
      'CylinderGeometry',
    );
  });
});
