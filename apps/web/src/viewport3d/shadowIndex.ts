/**
 * Simplified indices that stand in for heavy imported meshes while the shadow maps are drawn. The
 * camera pass, picking and measuring always see the full index: the swap happens in the mesh's
 * `onBeforeShadow` and is undone in `onAfterShadow`. three reads `geometry.index` at draw time, so
 * the stand-in shares the vertex buffers and adds no mesh and no draw call. The simplification
 * runs in a small pool of workers, once per geometry (copies of a model share geometries).
 */
import { BufferAttribute, DoubleSide, type BufferGeometry, type Material, type Mesh } from 'three';
import {
  SHADOW_TRIANGLES,
  type ShadowIndexRequest,
  type ShadowIndexResponse,
} from '../workers/shadowIndexProtocol';

/**
 * A mesh with fewer triangles casts with its own geometry: a stand-in is only kept when it saves
 * at least half, and simplification aims for `SHADOW_TRIANGLES`.
 */
export const STAND_IN_MIN_TRIANGLES = SHADOW_TRIANGLES * 2;
/** The longest a finished stand-in waits for the others before the shadows are redrawn, ms. */
export const REDRAW_WAIT_MS = 5000;
/**
 * Depth offset of a double-sided stand-in in the shadow maps (`polygonOffsetFactor` and
 * `polygonOffsetUnits`). three draws both faces of such a material into the maps, so the visible
 * surface shades itself, and a stand-in that strays from it turns that into blotches. The offset
 * pushes the caster away from the light; unlike casting back faces only, open sheets still cast.
 */
export const SHADOW_OFFSET_FACTOR = 4;
export const SHADOW_OFFSET_UNITS = 64;

const triangleCount = (g: BufferGeometry): number =>
  (g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0)) / 3;

/** A material whose shadow depends on the UVs, which the stand-in does not keep faithful. */
const cutOut = (m: Material & { alphaMap?: unknown }): boolean =>
  m.alphaTest > 0 || !!m.alphaMap || m.alphaToCoverage;

/** Whether this mesh is worth a stand-in and can have one. */
export function needsShadowStandIn(mesh: Mesh): boolean {
  const { geometry, material } = mesh;
  return (
    typeof Worker !== 'undefined' &&
    !(mesh as Mesh & { isSkinnedMesh?: boolean }).isSkinnedMesh &&
    !Array.isArray(material) &&
    !cutOut(material) &&
    geometry.groups.length === 0 &&
    geometry.drawRange.start === 0 &&
    geometry.drawRange.count === Infinity &&
    Object.keys(geometry.morphAttributes).length === 0 &&
    triangleCount(geometry) >= STAND_IN_MIN_TRIANGLES
  );
}

/** Tightly packed copies: the live arrays stay with the renderer, these are transferred away. */
function copyGeometry(g: BufferGeometry): { positions: Float32Array; indices: Uint32Array } {
  const position = g.getAttribute('position');
  let positions: Float32Array;
  if (
    !(position as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute &&
    position.array instanceof Float32Array &&
    position.itemSize === 3
  ) {
    positions = position.array.slice(0, position.count * 3);
  } else {
    // interleaved or quantised: the accessors apply the stride and the normalisation
    positions = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      positions[i * 3] = position.getX(i);
      positions[i * 3 + 1] = position.getY(i);
      positions[i * 3 + 2] = position.getZ(i);
    }
  }
  const index = g.index;
  const count = Math.floor(triangleCount(g)) * 3;
  const indices = new Uint32Array(count);
  if (index) indices.set(index.array.subarray(0, count));
  else for (let i = 0; i < count; i++) indices[i] = i;
  return { positions, indices };
}

interface Job {
  geometry: BufferGeometry;
  resolve(index: BufferAttribute | null): void;
}

const results = new WeakMap<BufferGeometry, Promise<BufferAttribute | null>>();
const queue: Job[] = [];
let running = 0;
let nextJob = 1;

const poolSize = (): number => Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 2));

/** Gives a worker the oldest waiting job, or ends it when there is none. */
function feed(worker: Worker): void {
  const job = queue.shift();
  if (!job) {
    worker.terminate();
    running--;
    flushWhenIdle();
    return;
  }
  const fail = (message: string) => {
    console.warn(`Shadow stand-in failed: ${message}`);
    worker.terminate();
    running--;
    job.resolve(null);
    pump();
    flushWhenIdle();
  };
  worker.onmessage = (e: MessageEvent<ShadowIndexResponse>) => {
    const res = e.data;
    if (res.type === 'error') {
      console.warn(`Shadow stand-in failed: ${res.message}`);
      job.resolve(null);
    } else {
      // a stand-in that saves less than half is not worth its memory
      const full = triangleCount(job.geometry) * 3;
      const useful = res.indices.length > 0 && res.indices.length <= full / 2;
      job.resolve(useful ? new BufferAttribute(res.indices, 1) : null);
    }
    feed(worker);
  };
  worker.onerror = (e) => {
    e.preventDefault?.();
    fail(e.message || 'the worker failed');
  };
  worker.onmessageerror = () => fail('the worker sent an unreadable message');
  try {
    const { positions, indices } = copyGeometry(job.geometry);
    const request: ShadowIndexRequest = { jobId: nextJob++, positions, indices };
    worker.postMessage(request, [positions.buffer, indices.buffer]);
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
}

/** Starts workers, up to the pool size, while jobs wait. */
function pump(): void {
  while (queue.length > 0 && running < poolSize()) {
    let worker: Worker;
    try {
      worker = new Worker(new URL('../workers/shadowIndex.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      // no worker to be had: these models cast with their full geometry
      for (const job of queue.splice(0)) job.resolve(null);
      return;
    }
    running++;
    feed(worker);
  }
}

/**
 * The stand-in index of a geometry, built once: null when the full index should be used (no
 * worker, a failure, or too little to gain). There is no main-thread fallback.
 */
export function shadowIndexFor(geometry: BufferGeometry): Promise<BufferAttribute | null> {
  let result = results.get(geometry);
  if (!result) {
    result = new Promise((resolve) => {
      queue.push({ geometry, resolve });
      pump();
    });
    results.set(geometry, result);
  }
  return result;
}

let standInsOn = true;

/** E2E switch: draw the shadow maps with the full geometry, to compare. */
export function setShadowStandIns(on: boolean): void {
  standInsOn = on;
}

/** The full index of each geometry that is swapped right now (it may be null: non-indexed). */
const originals = new WeakMap<BufferGeometry, BufferAttribute | null>();

type DepthOffset = Pick<Material, 'polygonOffset' | 'polygonOffsetFactor' | 'polygonOffsetUnits'>;

/** The depth material that carries the offset right now, with the values it had. */
let offset: { material: Material; previous: DepthOffset } | null = null;

function restoreOffset(): void {
  if (!offset) return;
  Object.assign(offset.material, offset.previous);
  offset = null;
}

function applyOffset(material: Material): void {
  restoreOffset();
  const { polygonOffset, polygonOffsetFactor, polygonOffsetUnits } = material;
  offset = { material, previous: { polygonOffset, polygonOffsetFactor, polygonOffsetUnits } };
  material.polygonOffset = true;
  material.polygonOffsetFactor = SHADOW_OFFSET_FACTOR;
  material.polygonOffsetUnits = SHADOW_OFFSET_UNITS;
  // the depth material is shared by other casters: if this draw throws, put the values back as
  // soon as the render has unwound, before anything else is drawn with it
  queueMicrotask(restoreOffset);
}

/** Makes `mesh` draw `standIn` into the shadow maps, and only there. */
export function installShadowIndex(mesh: Mesh, standIn: BufferAttribute): void {
  const restore = (geometry: BufferGeometry) => {
    restoreOffset();
    if (geometry.index === standIn) geometry.index = originals.get(geometry) ?? null;
  };
  mesh.onBeforeShadow = (_renderer, _object, _camera, _shadowCamera, geometry, depthMaterial) => {
    if (!standInsOn) return;
    // already swapped (a draw that threw): keep the original that was saved then
    if (geometry.index !== standIn) {
      originals.set(geometry, geometry.index);
      geometry.index = standIn;
    }
    if ((mesh.material as Material).side === DoubleSide) applyOffset(depthMaterial);
  };
  mesh.onAfterShadow = (_renderer, _object, _camera, _shadowCamera, geometry) => restore(geometry);
  // a shadow draw that threw never reached onAfterShadow: the camera pass restores it
  mesh.onBeforeRender = (_renderer, _scene, _camera, geometry) => restore(geometry);
}

let redraw: (() => void) | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function flush(): void {
  clearTimeout(timer);
  timer = undefined;
  const run = redraw;
  redraw = null;
  run?.();
}

const idle = (): boolean => running === 0 && queue.length === 0;

/**
 * Runs a gathered redraw once the last job is done, even if whoever waited for that job is gone
 * and asks for none. A timer, so that the last job's own request comes first.
 */
function flushWhenIdle(): void {
  if (!redraw || !idle()) return;
  clearTimeout(timer);
  timer = setTimeout(flush, 0);
}

/**
 * Asks for the shadow redraw that shows new stand-ins. While more are being built the requests
 * are gathered into one redraw when the queue empties, so opening many models does not redraw the
 * maps once per model; on a slow machine a request waits no longer than `REDRAW_WAIT_MS`.
 */
export function redrawShadowsSoon(invalidate: () => void): void {
  redraw = invalidate;
  if (idle()) queueMicrotask(flush);
  else timer ??= setTimeout(flush, REDRAW_WAIT_MS);
}
