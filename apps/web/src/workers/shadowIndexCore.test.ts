import { describe, expect, it } from 'vitest';
import { SphereGeometry } from 'three';
import { SHADOW_ERROR, handleShadowIndexRequest, simplifyForShadow } from './shadowIndexCore';
import { SHADOW_TRIANGLES } from './shadowIndexProtocol';

/** A unit sphere as a mesh with its normal seams, like an imported model's. */
function sphere(wide: number, high: number) {
  const g = new SphereGeometry(1, wide, high);
  return {
    positions: new Float32Array(g.getAttribute('position').array),
    indices: new Uint32Array(g.index!.array),
  };
}

/** How far inside the unit sphere the flat triangles of a mesh dip, at most. */
function sag(positions: Float32Array, indices: Uint32Array): number {
  let worst = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => indices[t + k]! * 3) as [number, number, number];
    const centre = [0, 1, 2].map(
      (k) => (positions[a + k]! + positions[b + k]! + positions[c + k]!) / 3,
    );
    worst = Math.max(worst, 1 - Math.hypot(...centre));
  }
  return worst;
}

describe('simplifyForShadow', () => {
  it('reduces a dense sphere to about the target, inside the error bound', async () => {
    const { positions, indices } = sphere(256, 192);
    expect(indices.length / 3).toBeGreaterThan(90_000);
    const before = positions.slice();
    const out = await simplifyForShadow(positions, indices);
    expect(out.length % 3).toBe(0);
    expect(out.length / 3).toBeLessThanOrEqual(SHADOW_TRIANGLES * 1.05);
    expect(out.length / 3).toBeGreaterThan(1000);
    expect(out.every((i) => i < positions.length / 3)).toBe(true);
    // the extent of the sphere is 2, so the bound is 2 * SHADOW_ERROR
    expect(sag(positions, out)).toBeLessThan(2 * SHADOW_ERROR);
    expect(positions).toEqual(before);
  });

  it('stops at the error bound before the triangle target on a rough surface', async () => {
    // a bumpy sphere: every bump is far larger than the bound, so it cannot be flattened
    const { positions, indices } = sphere(384, 256);
    for (let i = 0; i < positions.length; i += 3) {
      const [x, y, z] = [positions[i]!, positions[i + 1]!, positions[i + 2]!];
      const k = 1 + 0.05 * Math.sin(60 * x) * Math.sin(60 * y) * Math.sin(60 * z);
      positions.set([x * k, y * k, z * k], i);
    }
    const out = await simplifyForShadow(positions, indices);
    expect(out.length / 3).toBeGreaterThan(SHADOW_TRIANGLES);
    expect(out.length).toBeLessThan(indices.length);
  });

  it('joins a triangle soup at equal positions, so it can be simplified', async () => {
    const { positions, indices } = sphere(200, 150);
    const soup = new Float32Array(indices.length * 3);
    indices.forEach((v, i) => soup.set(positions.subarray(v * 3, v * 3 + 3), i * 3));
    const out = await simplifyForShadow(
      soup,
      Uint32Array.from(indices, (_, i) => i),
    );
    expect(out.length / 3).toBeLessThanOrEqual(SHADOW_TRIANGLES * 1.05);
  });

  it('leaves an already coarse model as it is', async () => {
    const { positions, indices } = sphere(8, 6);
    const out = await simplifyForShadow(positions, indices);
    // only the triangles that are degenerate at the poles may go
    expect(out.length).toBeGreaterThanOrEqual(indices.length * 0.8);
    expect(out.length).toBeLessThanOrEqual(indices.length);
  });
});

describe('handleShadowIndexRequest', () => {
  it('answers with a transferred index', async () => {
    const { positions, indices } = sphere(8, 6);
    const { res, transfer } = await handleShadowIndexRequest({ jobId: 4, positions, indices });
    expect(res).toMatchObject({ type: 'done', jobId: 4 });
    expect(res.type === 'done' && transfer).toEqual([res.type === 'done' && res.indices.buffer]);
  });

  it('answers a bad mesh with an error', async () => {
    const { res } = await handleShadowIndexRequest({
      jobId: 5,
      positions: new Float32Array(4),
      indices: new Uint32Array(3),
    });
    expect(res).toMatchObject({ type: 'error', jobId: 5 });
  });
});
