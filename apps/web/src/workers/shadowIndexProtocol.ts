/** Messages of the worker that builds the simplified indices drawn into shadow maps. */

/** Simplification stops here when the error bound has not stopped it first. */
export const SHADOW_TRIANGLES = 25_000;

export interface ShadowIndexRequest {
  jobId: number;
  /** Tightly packed x, y, z per vertex. A copy, transferred to the worker. */
  positions: Float32Array;
  /** Three per triangle. A copy, transferred to the worker. */
  indices: Uint32Array;
}

export type ShadowIndexResponse =
  /** `indices` point into the same vertices as the request's and are transferred back. */
  | { type: 'done'; jobId: number; indices: Uint32Array }
  | { type: 'error'; jobId: number; message: string };
