import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BackSide,
  BoxGeometry,
  Color,
  DoubleSide,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderTarget,
  type Material,
  type Matrix4,
  type ShaderMaterial,
  type Texture,
} from 'three';

// postprocessing and n8ao need a WebGL context; these stand-ins keep what the composer and the
// reflection pass use of them
const composers = vi.hoisted(() => [] as { passes: { name: string }[] }[]);
vi.mock('postprocessing', () => {
  class Pass {
    scene = { isStandIn: true };
    camera = { isStandIn: true };
    needsDepthTexture = false;
    renderToScreen = false;
    private material: unknown = null;
    constructor(public name = 'Pass') {}
    get fullscreenMaterial() {
      return this.material;
    }
    set fullscreenMaterial(m: unknown) {
      this.material = m;
    }
    setDepthTexture() {}
    getDepthTexture() {
      return null;
    }
    setSize() {}
    dispose() {}
  }
  class EffectComposer {
    passes: { name: string }[] = [];
    constructor() {
      composers.push(this);
    }
    addPass(p: { name: string }) {
      this.passes.push(p);
    }
    setSize() {}
    render() {}
    dispose() {}
  }
  class RenderPass extends Pass {
    ignoreBackground = false;
    clearPass = { overrideClearColor: null, overrideClearAlpha: 1 };
    constructor() {
      super('RenderPass');
    }
  }
  class Effect {
    constructor(public name: string) {}
  }
  class EffectPass extends Pass {
    constructor(_camera: unknown, effect: { name: string }) {
      super(`EffectPass(${effect.name})`);
    }
  }
  class AaEffect extends Effect {
    addEventListener() {}
  }
  return {
    Pass,
    EffectComposer,
    RenderPass,
    Effect,
    EffectPass,
    BlendFunction: { SRC: 0 },
    FXAAEffect: class extends AaEffect {
      constructor() {
        super('FXAAEffect');
      }
    },
    SMAAEffect: class extends AaEffect {
      constructor() {
        super('SMAAEffect');
      }
    },
    SMAAPreset: { HIGH: 2 },
  };
});
vi.mock('n8ao', () => ({
  N8AOPostPass: class {
    name = 'N8AOPostPass';
    configuration = {};
    renderTransparency() {}
  },
}));

import { AO_SETTINGS, SSR_SETTINGS } from '../lights/quality';
import { AoComposer } from './aoComposer';
import { SsrPass, surfaceOf, type SurfaceValues } from './ssrPass';

const out = (): SurfaceValues => ({ skip: false, faces: 9, roughness: 9, metalness: 9 });
const box = new BoxGeometry();

afterEach(() => {
  composers.length = 0;
});

describe('surfaceOf', () => {
  it("takes a mesh's own roughness, metalness and side", () => {
    const m = new MeshStandardMaterial({ roughness: 0.1, metalness: 0.3, side: DoubleSide });
    expect(surfaceOf(new Mesh(box, m), null, out())).toEqual({
      skip: false,
      faces: 2,
      roughness: 0.1,
      metalness: 0.3,
    });
    m.side = BackSide;
    expect(surfaceOf(new Mesh(box, m), null, out()).faces).toBe(1);
  });

  it('picks the material of the geometry group from a material array', () => {
    const mats: Material[] = [
      new MeshStandardMaterial({ roughness: 0.9 }),
      new MeshStandardMaterial({ roughness: 0.2 }),
    ];
    const mesh = new Mesh(box, mats);
    expect(surfaceOf(mesh, { materialIndex: 1 }, out()).roughness).toBe(0.2);
    expect(surfaceOf(mesh, null, out()).roughness).toBe(0.9);
  });

  it('leaves out transparent meshes, overlays and lines, and counts unlit materials as rough', () => {
    const glass = new MeshStandardMaterial({ roughness: 0.35, transparent: true, opacity: 0.3 });
    expect(surfaceOf(new Mesh(box, glass), null, out()).skip).toBe(true);
    const overlay = new Mesh(box, new MeshStandardMaterial({ roughness: 0 }));
    overlay.userData.cannotReceiveAO = true;
    expect(surfaceOf(overlay, null, out()).skip).toBe(true);
    expect(surfaceOf(new LineSegments(box, new LineBasicMaterial()), null, out())).toEqual({
      skip: true,
      faces: 0,
      roughness: 1,
      metalness: 0,
    });
    expect(surfaceOf(new Mesh(box, new MeshBasicMaterial()), null, out())).toMatchObject({
      skip: false,
      roughness: 1,
      metalness: 0,
    });
  });

  it('writes into the object it is given', () => {
    const o = out();
    expect(surfaceOf(new Mesh(box, new MeshStandardMaterial()), null, o)).toBe(o);
  });
});

describe('AoComposer', () => {
  const gl = {
    autoClear: true,
    getDrawingBufferSize: (v: { set: (w: number, h: number) => unknown }) => v.set(800, 600),
  };
  const build = (reflections: (typeof SSR_SETTINGS)[4] | null) =>
    new AoComposer(
      gl as never,
      new Scene(),
      new PerspectiveCamera(),
      AO_SETTINGS.high,
      reflections,
      () => undefined,
    );

  it('adds the reflection pass after ambient occlusion and before the composite, only when asked', () => {
    const plain = build(null);
    expect(plain.ssr).toBeNull();
    expect(composers[0]!.passes.map((p) => p.name)).toEqual([
      'RenderPass',
      'N8AOPostPass',
      'EffectPass(SceneCompositeEffect)',
      'EffectPass(SMAAEffect)',
    ]);

    const glossy = build(SSR_SETTINGS[4]);
    expect(glossy.ssr).toBeInstanceOf(SsrPass);
    expect(composers[1]!.passes.map((p) => p.name)).toEqual([
      'RenderPass',
      'N8AOPostPass',
      'SsrPass',
      'EffectPass(SceneCompositeEffect)',
      'EffectPass(SMAAEffect)',
    ]);
    // the composer hands its depth texture to every pass that asks for one
    expect(glossy.ssr!.needsDepthTexture).toBe(true);
  });
});

describe('SsrPass', () => {
  const targets = (pass: SsrPass) =>
    pass as unknown as {
      surfaceTarget: WebGLRenderTarget;
      reflectTarget: WebGLRenderTarget;
      surfaceMaterial: ShaderMaterial;
      marchMaterial: ShaderMaterial;
      compositeMaterial: ShaderMaterial;
    };

  it('marches at half resolution at level 4 and full at 5, with the level step counts', () => {
    const four = new SsrPass(new Scene(), new PerspectiveCamera(), SSR_SETTINGS[4]);
    four.setSize(801, 600);
    expect(targets(four).surfaceTarget.width).toBe(801);
    expect(targets(four).reflectTarget.width).toBe(401);
    expect(targets(four).reflectTarget.height).toBe(300);
    expect(targets(four).marchMaterial.defines).toMatchObject({ STEPS: '24', REFINE: '4' });

    const five = new SsrPass(new Scene(), new PerspectiveCamera(), SSR_SETTINGS[5]);
    five.setSize(801, 600);
    expect(targets(five).reflectTarget.width).toBe(801);
    expect(targets(five).marchMaterial.defines).toMatchObject({ STEPS: '40', REFINE: '6' });
  });

  it('keeps the depth texture the composer gives it', () => {
    const pass = new SsrPass(new Scene(), new PerspectiveCamera(), SSR_SETTINGS[4]);
    const depth = { isTexture: true } as unknown as Texture;
    pass.setDepthTexture(depth);
    expect(pass.getDepthTexture()).toBe(depth);
  });

  it("carries each mesh's values into the override material without allocating", () => {
    const pass = new SsrPass(new Scene(), new PerspectiveCamera(), SSR_SETTINGS[4]);
    const m = targets(pass).surfaceMaterial;
    const glossy = new Mesh(box, new MeshStandardMaterial({ roughness: 0.1, metalness: 0.5 }));
    m.onBeforeRender(null as never, null as never, null as never, box, glossy, null as never);
    expect(m.uniforms.roughness!.value).toBe(0.1);
    expect(m.uniforms.metalness!.value).toBe(0.5);
    expect(m.uniforms.skip!.value).toBe(0);
    expect(m.uniformsNeedUpdate).toBe(true);
    const glass = new Mesh(box, new MeshStandardMaterial({ transparent: true }));
    m.onBeforeRender(null as never, null as never, null as never, box, glass, null as never);
    expect(m.uniforms.skip!.value).toBe(1);
  });

  it('draws the surface buffer, the march and the composite, and restores the scene and renderer', () => {
    const scene = new Scene();
    const background = new Color('#123456');
    scene.background = background;
    const camera = new PerspectiveCamera();
    const pass = new SsrPass(scene, camera, SSR_SETTINGS[4]);
    const t = targets(pass);
    const calls: string[] = [];
    let target: unknown = null;
    const renderer = {
      shadowMap: { autoUpdate: true },
      getClearColor: (c: Color) => c.set('#abcdef'),
      getClearAlpha: () => 0.5,
      setClearColor: vi.fn(),
      clear: vi.fn(),
      setRenderTarget: (rt: unknown) => {
        target = rt;
      },
      render: (s: Scene) => {
        if (s === scene) {
          // the prepass: override material, no background, shadow maps left as they are
          expect(target).toBe(t.surfaceTarget);
          expect(scene.overrideMaterial).toBe(t.surfaceMaterial);
          expect(scene.background).toBeNull();
          expect(renderer.shadowMap.autoUpdate).toBe(false);
          calls.push('surface');
        } else {
          const material = pass.fullscreenMaterial;
          calls.push(
            material === t.marchMaterial
              ? `march:${target === t.reflectTarget}`
              : `composite:${target === output}`,
          );
        }
      },
    };
    const input = new WebGLRenderTarget(4, 4);
    const output = new WebGLRenderTarget(4, 4);
    pass.render(renderer as never, input, output);
    expect(calls).toEqual(['surface', 'march:true', 'composite:true']);
    expect(scene.background).toBe(background);
    expect(scene.overrideMaterial).toBeNull();
    expect(renderer.shadowMap.autoUpdate).toBe(true);
    // cleared to "nothing reflects", then the renderer's clear colour is put back
    expect(renderer.setClearColor).toHaveBeenNthCalledWith(1, 0x0000ff, 0);
    const restore = renderer.setClearColor.mock.calls[1] as [Color, number];
    expect(restore[0].getHexString()).toBe('abcdef');
    expect(restore[1]).toBe(0.5);
    expect(t.marchMaterial.uniforms.tColor!.value).toBe(input.texture);
    const projection = t.compositeMaterial.uniforms.projection!.value as Matrix4;
    expect(projection.equals(camera.projectionMatrix)).toBe(true);
  });

  it('disposes its buffers and materials', () => {
    const pass = new SsrPass(new Scene(), new PerspectiveCamera(), SSR_SETTINGS[5]);
    const t = targets(pass);
    const spies = [
      t.surfaceTarget,
      t.reflectTarget,
      t.surfaceMaterial,
      t.marchMaterial,
      t.compositeMaterial,
    ].map((o) => vi.spyOn(o, 'dispose'));
    pass.dispose();
    for (const s of spies) expect(s).toHaveBeenCalledTimes(1);
  });
});
