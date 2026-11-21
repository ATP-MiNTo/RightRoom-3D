import type { GlassPane } from '@rp/geometry';
import { glassLightBlock } from '@rp/schema';
import { Material, ShaderChunk, Vector4, type WebGLProgramParametersWithUniforms } from 'three';

/**
 * Light through window panes with opacity. A shadow map is binary, so a pane cannot cast a partial
 * shadow into it; dithering one did, but left a screen-door pattern on the floor. Instead the panes
 * cast nothing, and every lit material dims each shadowed light (sun, moon, spot and point lamps)
 * by the panes its ray crosses: the fragment's ray towards the light is intersected with each
 * pane's mid plane, and where it passes through the pane the light is multiplied by the pane's
 * transmittance, `1 - glassLightBlock(bucket)`. The result is an evenly dimmed patch whose amount
 * of light is exactly proportional to `1 - opacity`, with the walls' and frames' own soft shadow
 * edges, at every quality level.
 */

/** Panes with opacity the shader takes; clear panes let all light through and are left out. */
export const MAX_GLASS_PANES = 16;

/**
 * The band (metres, in the pane's plane) beyond a pane's edge over which its dimming fades out.
 * With the soft shadow filter, light reaches the floor in the frame's soft shadow edge too, as if
 * through the edge of the pane, so that light is dimmed as well: undimmed, it would leave a bright
 * rim around the patch. The filter's reach (`LIGHT_PENUMBRA`, across the light) stretches up to
 * about three times on a pane the light meets at a slant, so the band is `GLASS_EDGE_BAND` times
 * it. It only covers the frame and wall around the pane. Without filtering (quality 1) the shadow
 * edge is hard, and the dimming stops at the pane's edge (`GLASS_EDGE_HARD`).
 */
export const GLASS_EDGE_BAND = 3;
export const GLASS_EDGE_HARD = 0.001;

/** The uniforms every lit material shares. */
export const GLASS_UNIFORMS = {
  glassPaneCentre: { value: Array.from({ length: MAX_GLASS_PANES }, () => new Vector4()) },
  glassPaneHalf: { value: Array.from({ length: MAX_GLASS_PANES }, () => new Vector4()) },
  glassPaneCount: { value: 0 },
  glassPaneSoft: { value: GLASS_EDGE_HARD },
};

/** Values kept per pane: bucket, then min x, y, z and max x, y, z in mm. */
const PANE_FIELDS = 7;
/** What the shader was last given (one row of `PANE_FIELDS` per pane with opacity), reused. */
const fed = new Float64Array(MAX_GLASS_PANES * PANE_FIELDS);
let fedCount = 0;

/**
 * Feeds the panes to every lit material (one shared set of uniforms). Each pane's centre and half
 * size go in metres; `w` holds the transmittance on the centre and the axis across the pane (0 for
 * x, 2 for z) on the half size. Returns whether anything changed. It allocates nothing, and the
 * uniforms are only written when a pane changed, so the same panes cost one compare.
 */
export function setGlassPanes(panes: readonly GlassPane[]): boolean {
  let count = 0;
  let changed = false;
  for (const p of panes) {
    if (count === MAX_GLASS_PANES) break;
    if (glassLightBlock(p.bucket) <= 0) continue;
    const at = count * PANE_FIELDS;
    if (
      count >= fedCount ||
      fed[at] !== p.bucket ||
      fed[at + 1] !== p.min.x ||
      fed[at + 2] !== p.min.y ||
      fed[at + 3] !== p.min.z ||
      fed[at + 4] !== p.max.x ||
      fed[at + 5] !== p.max.y ||
      fed[at + 6] !== p.max.z
    ) {
      changed = true;
      fed[at] = p.bucket;
      fed[at + 1] = p.min.x;
      fed[at + 2] = p.min.y;
      fed[at + 3] = p.min.z;
      fed[at + 4] = p.max.x;
      fed[at + 5] = p.max.y;
      fed[at + 6] = p.max.z;
      writePane(count);
    }
    count++;
  }
  if (count !== fedCount) changed = true;
  fedCount = count;
  GLASS_UNIFORMS.glassPaneCount.value = count;
  return changed;
}

/** Writes pane `i` of `fed` into the uniforms, in metres. */
function writePane(i: number): void {
  const at = i * PANE_FIELDS;
  const x0 = fed[at + 1]! / 1000;
  const y0 = fed[at + 2]! / 1000;
  const z0 = fed[at + 3]! / 1000;
  const x1 = fed[at + 4]! / 1000;
  const y1 = fed[at + 5]! / 1000;
  const z1 = fed[at + 6]! / 1000;
  const block = glassLightBlock(fed[at]!);
  GLASS_UNIFORMS.glassPaneCentre.value[i]!.set(
    (x0 + x1) / 2,
    (y0 + y1) / 2,
    (z0 + z1) / 2,
    1 - block,
  );
  const across = x1 - x0 < z1 - z0 ? 0 : 2;
  GLASS_UNIFORMS.glassPaneHalf.value[i]!.set((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, across);
}

/** Sets the edge band: `soft` for a filtered shadow (metres), hard otherwise. */
export function setGlassEdge(soft: number): void {
  GLASS_UNIFORMS.glassPaneSoft.value = Math.max(soft, GLASS_EDGE_HARD);
}

/** The panes the shader dims light by, in mm, for E2E checks and tests. */
export function glassPanesInfo(): {
  bucket: number;
  block: number;
  min: number[];
  max: number[];
}[] {
  return Array.from({ length: fedCount }, (_, i) => {
    const row = Array.from(fed.subarray(i * PANE_FIELDS, (i + 1) * PANE_FIELDS));
    return {
      bucket: row[0]!,
      block: glassLightBlock(row[0]!),
      min: row.slice(1, 4),
      max: row.slice(4, 7),
    };
  });
}

const GLASS_GLSL = /* glsl */ `
#define GLASS_PANES ${MAX_GLASS_PANES}
uniform vec4 glassPaneCentre[ GLASS_PANES ];
uniform vec4 glassPaneHalf[ GLASS_PANES ];
uniform int glassPaneCount;
uniform float glassPaneSoft;
// The share of a light that reaches view-space point v along view-space direction d (towards the
// light) within reach metres, after the panes it crosses. Panes are in world space.
float glassTransmit( vec3 v, vec3 d, float reach ) {
  vec3 p = ( vec4( v - viewMatrix[ 3 ].xyz, 0.0 ) * viewMatrix ).xyz;
  vec3 l = normalize( ( vec4( d, 0.0 ) * viewMatrix ).xyz );
  float k = 1.0;
  for ( int i = 0; i < GLASS_PANES; i ++ ) {
    if ( i >= glassPaneCount ) break;
    vec4 c = glassPaneCentre[ i ];
    vec4 h = glassPaneHalf[ i ];
    bool acrossX = h.w < 1.0;
    float ln = acrossX ? l.x : l.z;
    if ( abs( ln ) < 1e-4 ) continue;
    vec3 q = p - c.xyz;
    // where the ray meets the pane's mid plane; a fragment on the pane's own light side is past it
    float t = - ( acrossX ? q.x : q.z ) / ln;
    if ( t <= 0.0 || t >= reach ) continue;
    q += l * t;
    vec2 off = abs( vec2( acrossX ? q.z : q.x, q.y ) ) - ( acrossX ? h.zy : h.xy );
    // full inside the pane, fading out beyond its edge, over the frame
    float cover = ( 1.0 - smoothstep( 0.0, glassPaneSoft, off.x ) )
      * ( 1.0 - smoothstep( 0.0, glassPaneSoft, off.y ) );
    k *= 1.0 - cover * ( 1.0 - c.w );
  }
  return k;
}
`;

/** The shadow lines of three's light loop, each followed by the panes' dimming of that light. */
const SHADOWED = [
  [
    'getPointShadow(',
    'pointLight.position - geometryPosition',
    'length( pointLight.position - geometryPosition )',
  ],
  [
    'getShadow( spotShadowMap',
    'spotLight.position - geometryPosition',
    'length( spotLight.position - geometryPosition )',
  ],
  ['getShadow( directionalShadowMap', 'directionalLight.direction', '1.0e4'],
] as const;

/** Three's light loop with every shadowed light dimmed by the panes. */
export const GLASS_LIGHTS_FRAGMENT = ShaderChunk.lights_fragment_begin
  .split('\n')
  .map((line) => {
    const hit = SHADOWED.find(
      ([call]) => line.includes(call) && line.includes('directLight.color *='),
    );
    if (!hit) return line;
    const indent = line.slice(0, line.length - line.trimStart().length);
    return `${line}\n${indent}directLight.color *= ( directLight.visible && receiveShadow ) ? glassTransmit( geometryPosition, ${hit[1]}, ${hit[2]} ) : 1.0;`;
  })
  .join('\n');

/** How many of three's shadowed light kinds the patch dims (all three, unless three changed). */
export const GLASS_PATCHED_LIGHTS =
  GLASS_LIGHTS_FRAGMENT.split('glassTransmit( geometryPosition').length - 1;

/** Adds the pane dimming to a lit material's shader; other shaders are left alone. */
export function patchGlassLight(shader: WebGLProgramParametersWithUniforms): void {
  if (!shader.fragmentShader.includes('#include <lights_fragment_begin>')) return;
  if (!shader.fragmentShader.includes('#include <shadowmap_pars_fragment>')) return;
  Object.assign(shader.uniforms, GLASS_UNIFORMS);
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <shadowmap_pars_fragment>',
      `#include <shadowmap_pars_fragment>\n${GLASS_GLSL}`,
    )
    .replace('#include <lights_fragment_begin>', GLASS_LIGHTS_FRAGMENT);
}

type CompileHook = Material['onBeforeCompile'];

/** Each material's own `onBeforeCompile`, composed with the pane patch (see `installGlassLight`). */
const ownHooks = new WeakMap<Material, CompileHook>();

/**
 * A material's own hook followed by the pane patch. The own hook runs first, so it still finds
 * three's includes it may look for; the patch then applies to whatever lit shader is left (and does
 * nothing when the hook already replaced the light loop, or when it runs twice). The composed
 * function reports the own hook's source as its `toString`, which three's default
 * `customProgramCacheKey` uses, so materials with different hooks still get different programs.
 */
export function composeGlassHook(own: CompileHook): CompileHook {
  const composed: CompileHook = function (this: Material, shader, renderer) {
    own.call(this, shader, renderer);
    patchGlassLight(shader);
  };
  composed.toString = () => own.toString();
  return composed;
}

let installed = false;

/**
 * Makes every material patch its shader with `patchGlassLight`, before any shader compiles, so
 * walls, floors, ceilings, objects (batched or not), imported models and the glass itself all
 * receive it. It composes with other users of the hook rather than replacing them: `onBeforeCompile`
 * on `Material.prototype` becomes an accessor; a material without a hook of its own reads the patch,
 * and assigning a hook to a material stores it with the patch composed after it
 * (`composeGlassHook`), once at assignment, so nothing is built per frame or per compile.
 * Assigning `null`, `undefined` or the patch itself goes back to the patch alone. A hook read back
 * from a material and chained into a new one runs the patch twice, which is harmless.
 */
export function installGlassLight(): void {
  if (installed) return;
  installed = true;
  Object.defineProperty(Material.prototype, 'onBeforeCompile', {
    configurable: true,
    get(this: Material): CompileHook {
      return ownHooks.get(this) ?? patchGlassLight;
    },
    set(this: Material, hook: CompileHook | null | undefined) {
      if (!hook || hook === patchGlassLight) ownHooks.delete(this);
      else ownHooks.set(this, composeGlassHook(hook));
    },
  });
}
