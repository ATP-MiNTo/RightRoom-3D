import { Pass } from 'postprocessing';
import {
  BackSide,
  Color,
  DoubleSide,
  HalfFloatType,
  Matrix4,
  NearestFilter,
  NoBlending,
  RGBAFormat,
  ShaderMaterial,
  Uniform,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Material,
  type Object3D,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { SsrSettings } from '../lights/quality';

/** Octahedral normal encoding, so a view-space normal fits two channels whatever way it faces. */
const NORMAL_CODEC = /* glsl */ `
vec2 octWrap(vec2 v) {
  return (1.0 - abs(v.yx)) * vec2(v.x >= 0.0 ? 1.0 : -1.0, v.y >= 0.0 ? 1.0 : -1.0);
}
vec2 encodeNormal(vec3 n) {
  n /= abs(n.x) + abs(n.y) + abs(n.z);
  return n.z >= 0.0 ? n.xy : octWrap(n.xy);
}
vec3 decodeNormal(vec2 f) {
  vec3 n = vec3(f, 1.0 - abs(f.x) - abs(f.y));
  float t = max(-n.z, 0.0);
  n.x += n.x >= 0.0 ? -t : t;
  n.y += n.y >= 0.0 ? -t : t;
  return normalize(n);
}
`;

/** View-space position from a screen uv and a depth-buffer value, for perspective and orthographic. */
const VIEW_POSITION = /* glsl */ `
uniform mat4 projection;
uniform mat4 projectionInverse;
vec3 viewPosition(vec2 uv, float depth) {
  vec4 p = projectionInverse * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
`;

const SURFACE_VERTEX = /* glsl */ `
varying vec3 vViewNormal;
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
void main() {
  #include <batching_vertex>
  #include <beginnormal_vertex>
  #include <morphinstance_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  vViewNormal = transformedNormal;
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  #include <logdepthbuf_vertex>
  vViewPosition = -mvPosition.xyz;
}
`;

/**
 * Writes the view-space normal (octahedral, rg), roughness (b) and metalness (a) of the mesh's own
 * material. `faces` copies the material's side (0 front, 1 back, 2 both), since this one material
 * is drawn double-sided for every mesh; `skip` drops meshes that never reflect.
 */
const SURFACE_FRAGMENT = /* glsl */ `
uniform float roughness;
uniform float metalness;
uniform float faces;
uniform float skip;
varying vec3 vViewNormal;
varying vec3 vViewPosition;
#include <logdepthbuf_pars_fragment>
${NORMAL_CODEC}
void main() {
  if (skip > 0.5) discard;
  if (faces < 0.5 && !gl_FrontFacing) discard;
  if (faces > 0.5 && faces < 1.5 && gl_FrontFacing) discard;
  #include <logdepthbuf_fragment>
  float len = length(vViewNormal);
  vec3 n = len > 0.01
    ? (gl_FrontFacing ? vViewNormal : -vViewNormal) / len
    : normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  gl_FragColor = vec4(encodeNormal(n), roughness, metalness);
}
`;

const SCREEN_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

/**
 * Marches the reflected view ray of each glossy pixel through the depth buffer and writes the
 * colour it hits, already weighted by Fresnel, gloss and the fades. Steps grow with the square of
 * the distance; a hit is refined by binary search and must face the ray.
 */
const MARCH_FRAGMENT = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tSurface;
uniform float maxDistance;
uniform float thickness;
uniform float maxRoughness;
uniform float edgeFade;
varying vec2 vUv;
${NORMAL_CODEC}
${VIEW_POSITION}
vec2 toUv(vec3 p) {
  vec4 c = projection * vec4(p, 1.0);
  return c.xy / c.w * 0.5 + 0.5;
}
float behind(vec3 q, out vec2 uv) {
  uv = toUv(q);
  float d = texture2D(tDepth, uv).r;
  return d >= 1.0 ? -1e6 : viewPosition(uv, d).z - q.z;
}
void main() {
  gl_FragColor = vec4(0.0);
  vec4 surface = texture2D(tSurface, vUv);
  float rough = surface.b;
  if (rough >= maxRoughness) return;
  float depth = texture2D(tDepth, vUv).r;
  if (depth >= 1.0 || texture2D(tColor, vUv).a <= 0.0) return;
  vec3 p = viewPosition(vUv, depth);
  vec3 n = decodeNormal(surface.rg);
  bool ortho = projection[2][3] == 0.0;
  vec3 v = ortho ? vec3(0.0, 0.0, 1.0) : normalize(-p);
  float nv = dot(n, v);
  if (nv <= 0.0) return;
  vec3 r = reflect(-v, n);
  // a ray back towards the eye shows what is beside or behind the camera, which is not on screen
  float facing = 1.0 - smoothstep(0.3, 0.8, dot(r, v));
  if (facing <= 0.0) return;
  vec3 origin = p + n * (0.004 + 0.001 * -p.z);
  float t0 = 0.0;
  float t1 = -1.0;
  float slack = thickness;
  vec2 uv;
  for (int i = 1; i <= STEPS; i++) {
    float s = float(i) / float(STEPS);
    float t = maxDistance * s * s;
    vec3 q = origin + r * t;
    if (!ortho && q.z > -0.05) break;
    float b = behind(q, uv);
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
    slack = thickness + abs(r.z) * (t - t0);
    if (b > 0.0 && b < slack) {
      t1 = t;
      break;
    }
    t0 = t;
  }
  if (t1 < 0.0) return;
  for (int j = 0; j < REFINE; j++) {
    float mid = 0.5 * (t0 + t1);
    if (behind(origin + r * mid, uv) > 0.0) t1 = mid;
    else t0 = mid;
  }
  float b = behind(origin + r * t1, uv);
  if (b < 0.0 || b > slack) return;
  vec4 hitSurface = texture2D(tSurface, uv);
  if (dot(decodeNormal(hitSurface.rg), r) > 0.2) return;
  vec4 hit = texture2D(tColor, uv);
  if (hit.a <= 0.0) return;
  vec2 edge = smoothstep(0.0, edgeFade, uv) * smoothstep(0.0, edgeFade, 1.0 - uv);
  float fade = edge.x * edge.y * facing * (1.0 - smoothstep(0.6, 1.0, t1 / maxDistance));
  float gloss = 1.0 - rough / maxRoughness;
  float f0 = mix(0.04, 0.6, surface.a);
  float fresnel = f0 + (max(1.0 - rough, f0) - f0) * pow(1.0 - nv, 5.0);
  gl_FragColor = vec4(hit.rgb * (fresnel * gloss * gloss * fade), 1.0);
}
`;

/**
 * Adds the reflections to the frame. A 3 by 3 gather over the reflection buffer, wider on rougher
 * surfaces, weighted by depth and normal so it never bleeds across an edge; at half resolution it
 * is also the depth-aware upsample.
 */
const COMPOSITE_FRAGMENT = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tSurface;
uniform sampler2D tReflect;
uniform vec2 reflectSize;
uniform float maxRoughness;
uniform float blurRadius;
uniform float baseRadius;
varying vec2 vUv;
${NORMAL_CODEC}
${VIEW_POSITION}
void main() {
  vec4 base = texture2D(tColor, vUv);
  vec4 surface = texture2D(tSurface, vUv);
  gl_FragColor = base;
  if (surface.b >= maxRoughness || base.a <= 0.0) return;
  float z = viewPosition(vUv, texture2D(tDepth, vUv).r).z;
  vec3 n = decodeNormal(surface.rg);
  float radius = baseRadius + blurRadius * surface.b / maxRoughness;
  float tolerance = 0.02 + 0.02 * -z;
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 offset = vec2(float(x), float(y));
      // the centre of the reflection texel, where the march read its depth and normal
      vec2 uv = (floor(vUv * reflectSize + offset * radius) + 0.5) / reflectSize;
      vec4 s = texture2D(tSurface, uv);
      float dz = abs(viewPosition(uv, texture2D(tDepth, uv).r).z - z);
      float w = (1.0 / (1.0 + dot(offset, offset)))
        * max(0.0, 1.0 - dz / tolerance)
        * pow(max(dot(decodeNormal(s.rg), n), 0.0), 8.0)
        * step(s.b, maxRoughness - 0.001);
      sum += texture2D(tReflect, uv).rgb * w;
      total += w;
    }
  }
  if (total > 0.0) gl_FragColor.rgb += sum / total * base.a;
}
`;

const screenMaterial = (
  fragmentShader: string,
  uniforms: Record<string, Uniform>,
  defines: Record<string, string> = {},
) =>
  new ShaderMaterial({
    vertexShader: SCREEN_VERTEX,
    fragmentShader,
    uniforms,
    defines,
    blending: NoBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

const target = (depthBuffer: boolean) =>
  new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    format: RGBAFormat,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    generateMipmaps: false,
    depthBuffer,
  });

/** What one draw writes to the surface buffer. */
export interface SurfaceValues {
  /** Left out: not a mesh, transparent (glass, door swings), hidden, or an overlay. */
  skip: boolean;
  /** The material's side: 0 front, 1 back, 2 both. */
  faces: number;
  roughness: number;
  metalness: number;
}

/**
 * Fills `out` with what a mesh's own material writes to the surface buffer. A material without
 * roughness (not a standard material) counts as fully rough. Writes into `out`, since it runs
 * for every draw of the prepass.
 */
export function surfaceOf(
  object: Object3D,
  group: { materialIndex?: number } | null,
  out: SurfaceValues,
): SurfaceValues {
  out.skip = true;
  out.faces = 0;
  out.roughness = 1;
  out.metalness = 0;
  if (!(object as { isMesh?: boolean }).isMesh || object.userData.cannotReceiveAO) return out;
  const own = (object as unknown as { material: Material | Material[] }).material;
  const m = Array.isArray(own) ? own[group?.materialIndex ?? 0] : own;
  if (!m || m.transparent || !m.visible) return out;
  const pbr = m as Material & { roughness?: number; metalness?: number };
  out.skip = false;
  out.faces = m.side === BackSide ? 1 : m.side === DoubleSide ? 2 : 0;
  if (typeof pbr.roughness === 'number') out.roughness = pbr.roughness;
  if (typeof pbr.metalness === 'number') out.metalness = pbr.metalness;
  return out;
}

/**
 * Screen-space reflections as a postprocessing pass, run on the linear, premultiplied colour
 * after ambient occlusion and before tone mapping. It draws the scene once more with one override
 * material into a surface buffer (view normal, roughness, metalness of each mesh's own material;
 * transparent meshes and lines are left out), marches reflection rays through the composer's
 * depth at full or half resolution, then adds the gathered result. Pixels at or above the maximum
 * roughness, and the background (alpha 0), are passed through untouched.
 */
export class SsrPass extends Pass {
  private readonly surfaceTarget = target(true);
  private readonly reflectTarget = target(false);
  private readonly surfaceMaterial: ShaderMaterial;
  private readonly marchMaterial: ShaderMaterial;
  private readonly compositeMaterial: ShaderMaterial;
  private readonly projection = new Uniform(new Matrix4());
  private readonly projectionInverse = new Uniform(new Matrix4());
  private readonly depth = new Uniform<Texture | null>(null);
  private readonly color = new Uniform<Texture | null>(null);
  private readonly reflectSize = new Uniform(new Vector2(1, 1));
  private readonly clearColor = new Color();
  private readonly surface: SurfaceValues = { skip: true, faces: 0, roughness: 1, metalness: 0 };

  constructor(
    private readonly viewScene: Scene,
    private readonly viewCamera: Camera,
    private readonly settings: SsrSettings,
  ) {
    super('SsrPass');
    this.needsDepthTexture = true;

    const surfaceUniforms = {
      roughness: new Uniform(1),
      metalness: new Uniform(0),
      faces: new Uniform(0),
      skip: new Uniform(1),
    };
    this.surfaceMaterial = new ShaderMaterial({
      vertexShader: SURFACE_VERTEX,
      fragmentShader: SURFACE_FRAGMENT,
      uniforms: surfaceUniforms,
      side: DoubleSide,
      blending: NoBlending,
      toneMapped: false,
    });
    // each mesh carries its own material's values into the one override material; nothing is
    // allocated per draw
    this.surfaceMaterial.onBeforeRender = (_r, _s, _c, _g, object, group) => {
      // three passes the geometry group ({ start, count, materialIndex }) or null
      const s = surfaceOf(object, group as { materialIndex?: number } | null, this.surface);
      surfaceUniforms.skip.value = s.skip ? 1 : 0;
      surfaceUniforms.faces.value = s.faces;
      surfaceUniforms.roughness.value = s.roughness;
      surfaceUniforms.metalness.value = s.metalness;
      this.surfaceMaterial.uniformsNeedUpdate = true;
    };

    const shared = {
      tColor: this.color,
      tDepth: this.depth,
      tSurface: new Uniform(this.surfaceTarget.texture),
      projection: this.projection,
      projectionInverse: this.projectionInverse,
      maxRoughness: new Uniform(settings.maxRoughness),
    };
    this.marchMaterial = screenMaterial(
      MARCH_FRAGMENT,
      {
        ...shared,
        maxDistance: new Uniform(settings.maxDistance),
        thickness: new Uniform(settings.thickness),
        edgeFade: new Uniform(settings.edgeFade),
      },
      { STEPS: String(settings.steps), REFINE: String(settings.refineSteps) },
    );
    this.compositeMaterial = screenMaterial(COMPOSITE_FRAGMENT, {
      ...shared,
      tReflect: new Uniform(this.reflectTarget.texture),
      reflectSize: this.reflectSize,
      blurRadius: new Uniform(settings.blurRadius),
      // at half resolution even a mirror takes its neighbours, which is the upsample
      baseRadius: new Uniform(settings.halfRes ? 1 : 0),
    });
    this.fullscreenMaterial = this.compositeMaterial;
  }

  override setDepthTexture(depthTexture: Texture | null): void {
    this.depth.value = depthTexture;
  }

  override getDepthTexture(): Texture {
    // the composer compares it with its own texture; null before one is set
    return this.depth.value as Texture;
  }

  override setSize(width: number, height: number): void {
    this.surfaceTarget.setSize(width, height);
    const w = this.settings.halfRes ? Math.max(1, Math.round(width / 2)) : width;
    const h = this.settings.halfRes ? Math.max(1, Math.round(height / 2)) : height;
    this.reflectTarget.setSize(w, h);
    this.reflectSize.value.set(w, h);
  }

  override render(
    renderer: WebGLRenderer,
    inputBuffer: WebGLRenderTarget,
    outputBuffer: WebGLRenderTarget,
  ): void {
    const scene = this.viewScene;
    const camera = this.viewCamera;
    this.projection.value.copy(camera.projectionMatrix);
    this.projectionInverse.value.copy(camera.projectionMatrixInverse);
    this.color.value = inputBuffer.texture;

    // the surface buffer: the scene once more with the override material, no background and no
    // shadow map update (the maps are current for this frame)
    const background = scene.background;
    const override = scene.overrideMaterial;
    const autoShadows = renderer.shadowMap.autoUpdate;
    renderer.getClearColor(this.clearColor);
    const clearAlpha = renderer.getClearAlpha();
    scene.background = null;
    scene.overrideMaterial = this.surfaceMaterial;
    renderer.shadowMap.autoUpdate = false;
    try {
      renderer.setRenderTarget(this.surfaceTarget);
      // normal (0, 0, 1), roughness 1: nothing reflects where nothing was drawn
      renderer.setClearColor(0x0000ff, 0);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);
    } finally {
      scene.background = background;
      scene.overrideMaterial = override;
      renderer.shadowMap.autoUpdate = autoShadows;
      renderer.setClearColor(this.clearColor, clearAlpha);
    }

    this.fullscreenMaterial = this.marchMaterial;
    renderer.setRenderTarget(this.reflectTarget);
    renderer.render(this.scene, this.camera);

    this.fullscreenMaterial = this.compositeMaterial;
    renderer.setRenderTarget(this.renderToScreen ? null : outputBuffer);
    renderer.render(this.scene, this.camera);
  }

  override dispose(): void {
    this.surfaceTarget.dispose();
    this.reflectTarget.dispose();
    this.surfaceMaterial.dispose();
    this.marchMaterial.dispose();
    this.compositeMaterial.dispose();
  }
}
