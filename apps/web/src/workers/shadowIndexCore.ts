import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import {
  SHADOW_TRIANGLES,
  type ShadowIndexRequest,
  type ShadowIndexResponse,
} from './shadowIndexProtocol';

/** The most a shadow stand-in may stray from the model, relative to the mesh's extent. */
export const SHADOW_ERROR = 0.002;

/**
 * A coarser index over the same vertices, for drawing shadow maps only. Vertices at the same
 * position are joined first: a depth pass reads positions alone, so the normal and UV seams that
 * would hold the simplifier back do not matter.
 */
export async function simplifyForShadow(
  positions: Float32Array,
  indices: Uint32Array,
): Promise<Uint32Array> {
  await MeshoptSimplifier.ready;
  const remap = MeshoptSimplifier.generatePositionRemap(positions, 3);
  // The duplicates must leave the vertex list too: the simplifier holds on to any position that
  // appears twice in it, referenced or not.
  const compact = new Int32Array(remap.length).fill(-1);
  const source: number[] = [];
  const welded = indices.map((i) => {
    const v = remap[i]!;
    if (compact[v] === -1) compact[v] = source.push(v) - 1;
    return compact[v]!;
  });
  const joined = new Float32Array(source.length * 3);
  source.forEach((v, i) => joined.set(positions.subarray(v * 3, v * 3 + 3), i * 3));
  const target = Math.min(welded.length, SHADOW_TRIANGLES * 3);
  const [result] = MeshoptSimplifier.simplify(welded, joined, 3, target, SHADOW_ERROR);
  // back to the model's own vertices
  return result.map((i) => source[i]!);
}

export async function handleShadowIndexRequest({
  jobId,
  positions,
  indices,
}: ShadowIndexRequest): Promise<{ res: ShadowIndexResponse; transfer: Transferable[] }> {
  try {
    const result = await simplifyForShadow(positions, indices);
    return { res: { type: 'done', jobId, indices: result }, transfer: [result.buffer] };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { res: { type: 'error', jobId, message }, transfer: [] };
  }
}
