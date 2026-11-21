import { N8AOPostPass } from 'n8ao';
import {
  BlendFunction,
  Effect,
  EffectComposer,
  EffectPass,
  FXAAEffect,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
} from 'postprocessing';
import {
  Color,
  HalfFloatType,
  Uniform,
  Vector2,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import type { AoSettings, SsrSettings } from '../lights/quality';
import { SsrPass } from './ssrPass';

/**
 * Tone maps the lit scene and lays it over the theme background. The scene is drawn into a
 * cleared, transparent buffer, so its colour is premultiplied by coverage: opaque surfaces have
 * alpha 1, the background 0 and glass in front of it its opacity. Un-premultiplying, tone mapping
 * with three's own ACES curve and blending over the background in sRGB, as the canvas blends, gives
 * what the canvas shows without the composer (where the background is a clear colour that is never
 * tone mapped). The result goes back to linear for the passes after it, the last of which encodes.
 */
const COMPOSITE_FRAGMENT = /* glsl */ `
uniform vec3 background;
#include <tonemapping_pars_fragment>
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float a = clamp(inputColor.a, 0.0, 1.0);
  vec3 lit = a > 0.0 ? ACESFilmicToneMapping(inputColor.rgb / a) : vec3(0.0);
  vec3 litOut = sRGBTransferOETF(vec4(lit, 1.0)).rgb;
  vec3 bgOut = sRGBTransferOETF(vec4(background, 1.0)).rgb;
  outputColor = sRGBTransferEOTF(vec4(mix(bgOut, litOut, a), 1.0));
}
`;

class SceneCompositeEffect extends Effect {
  constructor(background: Uniform<Color>) {
    super('SceneCompositeEffect', COMPOSITE_FRAGMENT, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map([['background', background]]),
    });
  }
}

/** Disposes what `Pass.dispose` misses on the AO pass: its full-screen quads and depth atlas. */
function disposeAoExtras(pass: N8AOPostPass): void {
  for (const value of Object.values(pass) as unknown[]) {
    if (typeof value !== 'object' || value === null) continue;
    const v = value as { dispose?: () => void; _mesh?: unknown; quad?: unknown };
    if (typeof v.dispose === 'function' && ('_mesh' in v || 'quad' in v)) v.dispose();
  }
}

/**
 * The frame with ambient occlusion: the scene into a half-float buffer with depth, n8ao's
 * occlusion multiplied in (in linear light, before tone mapping), screen-space reflections when
 * `reflections` is given (also linear), tone mapping and the background, then FXAA or SMAA, which
 * the canvas's MSAA cannot provide for a composed frame. It renders only when `render` is called,
 * so the on-demand frame loop decides when.
 */
export class AoComposer {
  private readonly composer: EffectComposer;
  private readonly ao: N8AOPostPass;
  private readonly background = new Uniform(new Color());
  /** The reflection pass, when the level has one. */
  readonly ssr: SsrPass | null;

  constructor(
    private readonly gl: WebGLRenderer,
    private readonly scene: Scene,
    camera: Camera,
    settings: AoSettings,
    reflections: SsrSettings | null,
    onChange: () => void,
  ) {
    const autoClear = gl.autoClear;
    this.composer = new EffectComposer(gl, { frameBufferType: HalfFloatType, multisampling: 0 });
    // the composer turns auto clear off for good; only its own render needs that
    gl.autoClear = autoClear;

    const scenePass = new RenderPass(scene, camera);
    // transparent black, so the composite can tell the background from the scene
    scenePass.ignoreBackground = true;
    scenePass.clearPass.overrideClearColor = new Color(0, 0, 0);
    scenePass.clearPass.overrideClearAlpha = 0;

    const size = gl.getDrawingBufferSize(new Vector2());
    this.ao = new N8AOPostPass(scene, camera, size.width, size.height);
    const c = this.ao.configuration;
    c.gammaCorrection = false;
    c.halfRes = settings.halfRes;
    c.aoSamples = settings.samples;
    c.denoiseSamples = settings.denoiseSamples;
    c.denoiseRadius = settings.denoiseRadius;
    c.aoRadius = settings.radius;
    c.distanceFalloff = settings.distanceFalloff;
    c.intensity = settings.intensity;
    // The pass redraws the scene's transparent objects to learn their coverage. The shadow maps
    // are already current for this frame, and re-rendering them with most objects hidden would
    // only cost time.
    const renderTransparency = this.ao.renderTransparency.bind(this.ao);
    this.ao.renderTransparency = (renderer) => {
      const auto = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      try {
        renderTransparency(renderer);
      } finally {
        renderer.shadowMap.autoUpdate = auto;
      }
    };

    const antialias =
      settings.antialias === 'smaa'
        ? new SMAAEffect({ preset: SMAAPreset.HIGH })
        : new FXAAEffect();
    // SMAA's lookup images load asynchronously; ask for a frame once they are in
    // (the typings list only its change event)
    (
      antialias as unknown as { addEventListener(type: 'load', fn: () => void): void }
    ).addEventListener('load', onChange);

    this.composer.addPass(scenePass);
    this.composer.addPass(this.ao);
    this.ssr = reflections ? new SsrPass(scene, camera, reflections) : null;
    if (this.ssr) this.composer.addPass(this.ssr);
    this.composer.addPass(new EffectPass(camera, new SceneCompositeEffect(this.background)));
    this.composer.addPass(new EffectPass(camera, antialias));
  }

  /** Sets the buffers to the canvas size in CSS pixels; the renderer's pixel ratio applies. */
  setSize(width: number, height: number): void {
    this.composer.setSize(width, height, false);
  }

  /** Draws one frame to the canvas in place of the renderer's own render. */
  render(delta: number): void {
    const bg = this.scene.background;
    if (bg instanceof Color) this.background.value.copy(bg);
    else this.background.value.setRGB(0, 0, 0);
    const autoClear = this.gl.autoClear;
    this.gl.autoClear = false;
    try {
      this.composer.render(delta);
    } finally {
      this.gl.autoClear = autoClear;
    }
  }

  dispose(): void {
    // the composer disposes its buffers and every pass (the reflection pass its own buffers and
    // materials); the AO pass's quads need a hand
    this.composer.dispose();
    disposeAoExtras(this.ao);
  }
}
