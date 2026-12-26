/** The parts of three's bundled meshoptimizer simplifier that we use; @types/three has none. */
declare module 'three/examples/jsm/libs/meshopt_simplifier.module.js' {
  export const MeshoptSimplifier: {
    ready: Promise<void>;
    /** For each vertex, the first vertex at the same position. */
    generatePositionRemap(positions: Float32Array, stride: number): Uint32Array;
    /** `targetError` is relative to the mesh's extent. Returns the new index and its error. */
    simplify(
      indices: Uint32Array,
      positions: Float32Array,
      stride: number,
      targetIndexCount: number,
      targetError: number,
    ): [Uint32Array, number];
  };
}
