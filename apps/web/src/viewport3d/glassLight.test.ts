import type { GlassPane } from '@rp/geometry';
import { Material, MeshStandardMaterial, ShaderChunk } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import {
  GLASS_EDGE_HARD,
  GLASS_LIGHTS_FRAGMENT,
  GLASS_PATCHED_LIGHTS,
  GLASS_UNIFORMS,
  MAX_GLASS_PANES,
  glassPanesInfo,
  installGlassLight,
  patchGlassLight,
  setGlassEdge,
  setGlassPanes,
} from './glassLight';

/** A 1200 by 1200 mm pane in a wall along x (6 mm across z), sill at 900. */
const pane = (bucket: number, x = 2000): GlassPane => ({
  min: { x, y: 900, z: 4597 },
  max: { x: x + 1200, y: 2100, z: 4603 },
  bucket,
});

const shaderOf = (fragmentShader: string) =>
  ({ vertexShader: '', fragmentShader, uniforms: {} }) as unknown as Parameters<
    typeof patchGlassLight
  >[0];

afterEach(() => {
  setGlassPanes([]);
});

describe('glass light uniforms', () => {
  it('feeds only panes with opacity, in metres, with their transmittance and the axis across them', () => {
    expect(setGlassPanes([pane(0), pane(50), pane(100, 4000)])).toBe(true);
    expect(GLASS_UNIFORMS.glassPaneCount.value).toBe(2);
    const [c0, c1] = GLASS_UNIFORMS.glassPaneCentre.value;
    const [h0] = GLASS_UNIFORMS.glassPaneHalf.value;
    const close = (got: number[], want: number[]) =>
      want.forEach((v, i) => expect(got[i]).toBeCloseTo(v, 9));
    close(c0!.toArray(), [2.6, 1.5, 4.6, 0.5]);
    expect(c1!.w).toBeCloseTo(0, 9);
    // thin along z: the axis across the pane is z (2)
    close(h0!.toArray(), [0.6, 0.6, 0.003, 2]);
    expect(glassPanesInfo().map((p) => [p.bucket, p.block])).toEqual([
      [50, 0.5],
      [100, 1],
    ]);
  });

  it('marks a pane in a wall along y as thin in x', () => {
    setGlassPanes([
      { min: { x: 4997, y: 900, z: 2000 }, max: { x: 5003, y: 2100, z: 3000 }, bucket: 25 },
    ]);
    expect(GLASS_UNIFORMS.glassPaneHalf.value[0]!.w).toBe(0);
    expect(GLASS_UNIFORMS.glassPaneCentre.value[0]!.w).toBeCloseTo(0.75, 9);
  });

  it('reports no change for the same panes, and takes at most the shader limit', () => {
    setGlassPanes([pane(50)]);
    expect(setGlassPanes([pane(50)])).toBe(false);
    const many = Array.from({ length: MAX_GLASS_PANES + 4 }, (_, i) => pane(40, i * 2000));
    expect(setGlassPanes(many)).toBe(true);
    expect(GLASS_UNIFORMS.glassPaneCount.value).toBe(MAX_GLASS_PANES);
    setGlassPanes([]);
    expect(GLASS_UNIFORMS.glassPaneCount.value).toBe(0);
  });

  it('keeps the edge band from collapsing to zero', () => {
    setGlassEdge(0);
    expect(GLASS_UNIFORMS.glassPaneSoft.value).toBe(GLASS_EDGE_HARD);
    setGlassEdge(0.06);
    expect(GLASS_UNIFORMS.glassPaneSoft.value).toBe(0.06);
    setGlassEdge(0);
  });
});

describe('glass light shader patch', () => {
  it('dims the point, spot and directional lights right after their shadow', () => {
    expect(GLASS_PATCHED_LIGHTS).toBe(3);
    const lines = GLASS_LIGHTS_FRAGMENT.split('\n');
    for (const call of [
      'getPointShadow(',
      'getShadow( spotShadowMap',
      'getShadow( directionalShadowMap',
    ]) {
      const at = lines.findIndex((l) => l.includes(call));
      expect(lines[at + 1], call).toContain('glassTransmit( geometryPosition');
    }
    // everything else in three's light loop is kept
    expect(
      GLASS_LIGHTS_FRAGMENT.replace(
        /\n\s*directLight\.color \*= \( directLight\.visible && receiveShadow \) \? glassTransmit\([^\n]*/g,
        '',
      ),
    ).toBe(ShaderChunk.lights_fragment_begin);
  });

  it('patches a lit shader and shares one set of uniforms', () => {
    const lit = shaderOf(
      '#include <shadowmap_pars_fragment>\nvoid main() {\n#include <lights_fragment_begin>\n}',
    );
    patchGlassLight(lit);
    expect(lit.fragmentShader).toContain('float glassTransmit(');
    expect(lit.fragmentShader).not.toContain('#include <lights_fragment_begin>');
    expect(lit.uniforms.glassPaneCentre).toBe(GLASS_UNIFORMS.glassPaneCentre);
    expect(lit.uniforms.glassPaneCount).toBe(GLASS_UNIFORMS.glassPaneCount);
  });

  it('leaves unlit shaders alone', () => {
    const unlit = shaderOf('void main() { gl_FragColor = vec4(1.0); }');
    patchGlassLight(unlit);
    expect(unlit.fragmentShader).toBe('void main() { gl_FragColor = vec4(1.0); }');
    expect(unlit.uniforms).toEqual({});
  });

  it('installs the patch for every material that has no hook of its own', () => {
    const before = Material.prototype.onBeforeCompile;
    try {
      installGlassLight();
      expect(new MeshStandardMaterial().onBeforeCompile).toBe(patchGlassLight);
    } finally {
      Material.prototype.onBeforeCompile = before;
    }
  });
});
