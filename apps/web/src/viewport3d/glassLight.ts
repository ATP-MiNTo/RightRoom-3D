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

/** What the shader was last given, for tests: one entry per pane with opacity. */
let fed: { bucket: number; block: number; min: number[]; max: number[] }[] = [];

/**
 * Feeds the panes to every lit material (one shared set of uniforms). Each pane's centre and half
 * size go in metres; `w` holds the transmittance on the centre and the axis across the pane (0 for
 * x, 2 for z) on the half size. Returns whether anything changed.
 */
export function setGlassPanes(panes: readonly GlassPane[]): boolean {
  const next = panes
    .filter((p) => glassLightBlock(p.bucket) > 0)
    .slice(0, MAX_GLASS_PANES)
    .map((p) => ({
      bucket: p.bucket,
      block: glassLightBlock(p.bucket),
      min: [p.min.x, p.min.y, p.min.z],
      max: [p.max.x, p.max.y, p.max.z],
    }));
  if (JSON.stringify(next) === JSON.stringify(fed)) return false;
  fed = next;
  next.forEach((p, i) => {
    const [x0, y0, z0] = p.min.map((v) => v / 1000) as [number, number, number];
    const [x1, y1, z1] = p.max.map((v) => v / 1000) as [number, number, number];
    GLASS_UNIFORMS.glassPaneCentre.value[i]!.set(
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      (z0 + z1) / 2,
      1 - p.block,
    );
    const across = x1 - x0 < z1 - z0 ? 0 : 2;
    GLASS_UNIFORMS.glassPaneHalf.value[i]!.set((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, across);
  });
  GLASS_UNIFORMS.glassPaneCount.value = next.length;
  return true;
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
  return fed.map((p) => ({ ...p }));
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

let installed = false;

/**
 * Makes every material patch its shader with `patchGlassLight` (three's default `onBeforeCompile`
 * does nothing, so materials that set their own are not touched). Called once, before the first
 * frame, so walls, floors, ceilings, objects, imported models and the glass itself all receive it.
 */
export function installGlassLight(): void {
  if (installed) return;
  installed = true;
  Material.prototype.onBeforeCompile = patchGlassLight;
}
