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
import { SKY_INSET } from '@rp/geometry';
import { LAMP_SHADOW_MAX, QUALITY_LEVELS } from '../lights/quality';
import { shadowFit, type DirectionalRig } from '../lights/rig';
import { FIXTURES, fixtureGeometry } from './lampFixtures';
import {
  CONE_VERTICES,
  aimSpot,
  applyDirectional,
  applyLamp,
  applyShadowType,
  applySky,
  disposeShadow,
  makeLampLight,
  setShadowBias,
  SKY_SHADOW_NORMAL_BIAS,
  SUN_SHADOW_BIAS,
  SUN_SHADOW_NORMAL_BIAS,
  POINT_SHADOW_NORMAL_BIAS,
  SPOT_SHADOW_NORMAL_BIAS,
  makeSkyLight,
  writeCone,
} from './lightApply';

const WHITE = { r: 1, g: 1, b: 1 };

describe('window sky light', () => {
  it('is a wide, soft spot at the origin of its own space, with a decay that is gentle', () => {
    const l = makeSkyLight();
    expect(l).toBeInstanceOf(SpotLight);
    expect(l.position.toArray()).toEqual([0, 0, 0]);
    expect((l.angle * 180) / Math.PI).toBeCloseTo(60, 9);
    expect(l.penumbra).toBeGreaterThan(0.3);
    expect(l.decay).toBe(1);
    expect(l.shadow.camera.near).toBeLessThan(0.1);
  });

  it('writes colour and intensity, and casts a shadow only while lit', () => {
    const l = makeSkyLight();
    applySky(l, { r: 0.5, g: 0.6, b: 1 }, 2, QUALITY_LEVELS[3]);
    expect(l.intensity).toBe(2);
    expect(l.visible).toBe(true);
    expect(l.castShadow).toBe(true);
    expect([l.color.r, l.color.g, l.color.b]).toEqual([0.5, 0.6, 1]);
    applySky(l, WHITE, 0, QUALITY_LEVELS[3]);
    expect(l.visible).toBe(false);
    expect(l.castShadow).toBe(false);
  });

  it('caps its shadow map like a lamp and follows the quality filter radius', () => {
    const l = makeSkyLight();
    applySky(l, WHITE, 1, QUALITY_LEVELS[1]);
    expect(l.shadow.mapSize.x).toBe(512);
    applySky(l, WHITE, 1, QUALITY_LEVELS[5]);
    expect(l.shadow.mapSize.x).toBe(LAMP_SHADOW_MAX);
    expect(l.shadow.radius).toBe(QUALITY_LEVELS[5].radius);
  });
});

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

  it('resizes a strip in place to its length', () => {
    const r = new RectAreaLight(0xffffff, 1, 1, 0.04);
    applyLamp(r, WHITE, 10, 0, false, QUALITY_LEVELS[3], 2.5);
    expect(r.width).toBe(2.5);
    applyLamp(r, WHITE, 10, 0, false, QUALITY_LEVELS[3]);
    expect(r.width).toBe(1);
    expect(r.height).toBe(0.04);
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
    expect(cam.right).toBe(fit.right);
    expect(cam.left).toBe(fit.left);
    expect(cam.top).toBe(fit.top);
    expect(cam.bottom).toBe(fit.bottom);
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

describe('makeLampLight', () => {
  it('makes the light type of each kind', () => {
    expect(makeLampLight('strip')).toBeInstanceOf(RectAreaLight);
    expect(makeLampLight('spot')).toBeInstanceOf(SpotLight);
    expect(makeLampLight('pendant')).toBeInstanceOf(SpotLight);
    for (const k of ['ceiling', 'wall', 'floor', 'table'] as const)
      expect(makeLampLight(k)).toBeInstanceOf(PointLight);
  });

  it('puts every light at the origin of the lamp, a spot too (three starts it at y = 1)', () => {
    // the regression behind "the pendant gives no light": a spot a metre above its anchor sat
    // above the ceiling, whose shadow blacked out the beam
    for (const k of ['ceiling', 'pendant', 'wall', 'floor', 'table', 'spot', 'strip'] as const) {
      const l = makeLampLight(k);
      expect([l.position.x, l.position.y, l.position.z], k).toEqual([0, 0, 0]);
    }
  });

  it('starts a strip one metre long and 4 cm wide', () => {
    const r = makeLampLight('strip') as RectAreaLight;
    expect([r.width, r.height]).toEqual([1, 0.04]);
  });
});

describe('aimSpot', () => {
  it('points straight down at tilt 0 and leans towards +z as the tilt grows', () => {
    const s = new SpotLight();
    aimSpot(s, 0);
    expect(s.target.position.x).toBeCloseTo(0, 9);
    expect(s.target.position.y).toBeCloseTo(-1, 9);
    expect(s.target.position.z).toBeCloseTo(0, 9);
    aimSpot(s, 30);
    expect(s.target.position.y).toBeCloseTo(-Math.cos(Math.PI / 6), 9);
    expect(s.target.position.z).toBeCloseTo(Math.sin(Math.PI / 6), 9);
    aimSpot(s, 80);
    expect(s.target.position.length()).toBeCloseTo(1, 9);
  });
});

describe('writeCone', () => {
  const out = () => new Float32Array(CONE_VERTICES * 3);
  const vertex = (a: Float32Array, i: number) => [a[i * 3]!, a[i * 3 + 1]!, a[i * 3 + 2]!];

  it('draws a rim of the beam half-angle around the aim, and spokes from the apex', () => {
    const a = out();
    writeCone(a, 90, 0, 2);
    // straight down, 90 degrees wide: rim radius = 2 * tan(45) = 2 at 2 m below
    for (let i = 0; i < 48; i += 2) {
      const [x, y, z] = vertex(a, i);
      expect(Math.hypot(x!, z!)).toBeCloseTo(2, 5);
      expect(y).toBeCloseTo(-2, 5);
    }
    // the last four segments start at the apex
    for (let k = 0; k < 4; k++) expect(vertex(a, 48 + k * 2)).toEqual([0, 0, 0]);
    expect(a.length).toBe(CONE_VERTICES * 3);
  });

  it('tilts the rim with the aim and keeps it a circle', () => {
    const a = out();
    writeCone(a, 60, 40, 1);
    const t = (40 * Math.PI) / 180;
    const centre = [0, -Math.cos(t), Math.sin(t)];
    const radius = Math.tan(Math.PI / 6);
    for (let i = 0; i < 48; i += 2) {
      const v = vertex(a, i);
      const d = Math.hypot(v[0]! - centre[0]!, v[1]! - centre[1]!, v[2]! - centre[2]!);
      expect(d).toBeCloseTo(radius, 5);
      // every rim point is at the same angle from the aim
      const along = (v[0]! * 0 + v[1]! * centre[1]! + v[2]! * centre[2]!) / Math.hypot(...v);
      expect(along).toBeCloseTo(Math.cos(Math.PI / 6), 5);
    }
  });

  it('rewrites the same array in place', () => {
    const a = out();
    writeCone(a, 30, 0, 1);
    const first = a.slice();
    writeCone(a, 90, 0, 1);
    expect(a).not.toEqual(first);
  });
});

describe('shadow biases', () => {
  it('sets both biases on a light', () => {
    const l = new DirectionalLight();
    setShadowBias(l, SUN_SHADOW_BIAS, SUN_SHADOW_NORMAL_BIAS);
    expect(l.shadow.bias).toBe(SUN_SHADOW_BIAS);
    expect(l.shadow.normalBias).toBe(SUN_SHADOW_NORMAL_BIAS);
  });

  it('keeps every normal bias small enough not to detach a shadow from its caster', () => {
    // the window spot sits SKY_INSET mm inside the exterior face, so it must stay well below it
    expect(SKY_SHADOW_NORMAL_BIAS * 1000).toBeLessThan(SKY_INSET / 2);
    expect(makeSkyLight().shadow.normalBias).toBe(SKY_SHADOW_NORMAL_BIAS);
    expect((makeLampLight('spot') as SpotLight).shadow.normalBias).toBe(SPOT_SHADOW_NORMAL_BIAS);
    expect((makeLampLight('table') as PointLight).shadow.normalBias).toBe(POINT_SHADOW_NORMAL_BIAS);
    for (const n of [SUN_SHADOW_NORMAL_BIAS, SPOT_SHADOW_NORMAL_BIAS, POINT_SHADOW_NORMAL_BIAS])
      expect(n).toBeLessThanOrEqual(0.01);
  });
});
