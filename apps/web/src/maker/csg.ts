import type { Manifold as ManifoldT, ManifoldToplevel } from 'manifold-3d/manifold.js';
import type { MakerShape } from '@rp/schema';
import {
  MAKER_SEGMENTS,
  boundsOfPositions,
  isEmptyResult,
  shapeMatrix,
  type MakerBounds,
} from '@rp/geometry';

/**
 * The boolean solver. Manifold is WebAssembly, loaded on first use from this chunk only, and its
 * wasm file is served from the app's own origin (Vite `?url`). Lengths stay in mm here.
 */
let loading: Promise<ManifoldToplevel> | null = null;

export function loadManifold(): Promise<ManifoldToplevel> {
  loading ??= (async () => {
    const [{ default: Module }, { default: wasmUrl }] = await Promise.all([
      import('manifold-3d/manifold.js'),
      import('manifold-3d/manifold.wasm?url'),
    ]);
    const lib = await Module({ locateFile: () => wasmUrl });
    lib.setup();
    return lib;
  })().catch((e: unknown) => {
    loading = null; // a failed load is not cached, so the next call retries
    throw e;
  });
  return loading;
}

/** Triangles of one colour as an xyz soup in mm (three numbers per vertex, three vertices per triangle). */
export interface ColorRun {
  color: string;
  positions: Float32Array;
}

export interface MakerSolid {
  runs: ColorRun[];
  bounds: MakerBounds;
}

function primitive(lib: ManifoldToplevel, s: MakerShape): ManifoldT {
  const { Manifold } = lib;
  if (s.kind === 'box') return Manifold.cube([s.size.x, s.size.y, s.size.z], true);
  if (s.kind === 'sphere') return Manifold.sphere(s.radius, MAKER_SEGMENTS);
  // manifold stands cylinders along z; turn it to stand along y
  const along = Manifold.cylinder(s.height, s.radius, s.radius, MAKER_SEGMENTS, true);
  const upright = along.rotate([-90, 0, 0]);
  along.delete();
  return upright;
}

/**
 * Applies the shapes in list order: an 'add' unions, a 'subtract' cuts from everything above it
 * (and does nothing when nothing is above it). Returns null when the result is empty.
 */
export async function solveShapes(shapes: readonly MakerShape[]): Promise<MakerSolid | null> {
  const lib = await loadManifold();
  const colorOfId = new Map<number, string>();
  let acc: ManifoldT | null = null;
  try {
    for (const s of shapes) {
      const prim = primitive(lib, s);
      const tagged = prim.asOriginal();
      prim.delete();
      colorOfId.set(tagged.originalID(), s.color.toLowerCase());
      const m = shapeMatrix(s.position, s.rotation);
      const placed = tagged.transform(m as Parameters<ManifoldT['transform']>[0]);
      tagged.delete();
      if (s.operation === 'add') {
        const next: ManifoldT = acc ? acc.add(placed) : placed;
        if (acc) {
          acc.delete();
          placed.delete();
        }
        acc = next;
      } else {
        if (acc) {
          const next: ManifoldT = acc.subtract(placed);
          acc.delete();
          acc = next;
        }
        placed.delete();
      }
    }
    if (!acc || acc.isEmpty()) return null;
    const mesh = acc.getMesh();
    const stride = mesh.numProp;
    const tris = mesh.triVerts;
    const runIndex = mesh.runIndex.length ? mesh.runIndex : new Uint32Array([0, tris.length]);
    const runIds = mesh.runOriginalID;
    const byColor = new Map<string, number[]>();
    for (let r = 0; r < runIndex.length - 1; r++) {
      const color = colorOfId.get(runIds[r] ?? -1) ?? shapes[0]!.color.toLowerCase();
      const out = byColor.get(color) ?? [];
      byColor.set(color, out);
      for (let i = runIndex[r]!; i < runIndex[r + 1]!; i++) {
        const v = tris[i]! * stride;
        out.push(mesh.vertProperties[v]!, mesh.vertProperties[v + 1]!, mesh.vertProperties[v + 2]!);
      }
    }
    const runs = [...byColor].map(([color, p]) => ({ color, positions: new Float32Array(p) }));
    const bounds = boundsOfPositions(mesh.vertProperties, stride);
    if (isEmptyResult(tris, bounds) || !bounds) return null;
    return { runs, bounds };
  } finally {
    acc?.delete();
  }
}
