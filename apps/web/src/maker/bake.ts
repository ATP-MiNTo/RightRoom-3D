import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { bakedDims, recentreOffset } from '@rp/geometry';
import type { MakerShape, Size } from '@rp/schema';
import { solveShapes } from './csg';
import { buildSolidGroup, disposeGroup } from './meshBuild';

export interface Baked {
  glb: ArrayBuffer;
  /** Integer-mm size of the result. */
  dims: Size;
}

/** Why a bake produced nothing. */
export const EMPTY_MESSAGE = 'Nothing is left after the subtractions. Add a shape or undo a cut.';

/**
 * Solves the shapes and writes a binary GLB, re-centred so the origin is the bottom centre of the
 * footprint. Returns null when the result is empty.
 */
export async function bakeShapes(shapes: readonly MakerShape[]): Promise<Baked | null> {
  const solid = await solveShapes(shapes);
  if (!solid) return null;
  const group = buildSolidGroup(solid, recentreOffset(solid.bounds));
  try {
    const out = await new GLTFExporter().parseAsync(group, { binary: true });
    if (!(out instanceof ArrayBuffer)) throw new Error('The GLB export returned JSON');
    return { glb: out, dims: bakedDims(solid.bounds) };
  } finally {
    disposeGroup(group);
  }
}
