import { hasFloorSwing } from '@rp/geometry';
import { parseFaceKey, type Id, type Project } from '@rp/schema';
import { create } from 'zustand';
import type { DirtySet } from '../store/dirty';
import { useProjectStore } from '../store/projectStore';
import { buildScene } from '../workers/geometryCore';
import type { BuildRequest, BuildResponse, SceneSlice } from '../workers/geometryProtocol';
import { meshCache } from './meshCache';

/** Bumped whenever the cache changes; scene components subscribe to this one number. */
export const useSceneVersion = create<{ version: number; lastMeshUpdateMs: number }>()(() => ({
  version: 0,
  lastMeshUpdateMs: 0,
}));

export function sliceOf(p: Project, wallIds: readonly Id[]): SceneSlice {
  const nodes: SceneSlice['nodes'] = {};
  for (const n of Object.values(p.nodes)) nodes[n.id] = n.pos;
  const walls: SceneSlice['walls'] = {};
  const faces: SceneSlice['faces'] = {};
  for (const w of Object.values(p.walls)) {
    walls[w.id] = { id: w.id, a: w.startNodeId, b: w.endNodeId, thickness: w.thickness };
    faces[w.id] = w.faces;
  }
  const wanted = new Set(wallIds);
  const openings: SceneSlice['openings'] = {};
  for (const o of Object.values(p.openings)) {
    if (!wanted.has(o.wallId)) continue;
    (openings[o.wallId] ??= []).push(o);
  }
  const sections = Object.values(p.ceilings).flatMap((c) =>
    c.shape.kind === 'flat'
      ? [
          {
            id: c.id,
            polygon: c.polygon,
            height: c.shape.height,
            ...(c.materialId ? { materialId: c.materialId } : {}),
          },
        ]
      : [],
  );
  // Materials live on the active variant of the room a face or floor belongs to.
  const faceMaterials: NonNullable<SceneSlice['faceMaterials']> = {};
  const floorMaterials: NonNullable<SceneSlice['floorMaterials']> = {};
  for (const room of Object.values(p.rooms)) {
    const variant = p.variants[room.activeVariantId];
    if (!variant) continue;
    if (variant.floorMaterialId)
      floorMaterials[[...room.wallIds].sort().join('|')] = variant.floorMaterialId;
    for (const [key, materialId] of Object.entries(variant.faceMaterials)) {
      const face = parseFaceKey(key);
      // a face counts only while its wall still bounds the room
      if (!face || !wanted.has(face.wallId) || !room.wallIds.includes(face.wallId)) continue;
      (faceMaterials[face.wallId] ??= {})[face.side] = materialId;
    }
  }
  const swings: SceneSlice['swings'] = Object.values(p.openings).filter((o) =>
    hasFloorSwing(o.kind),
  );
  return { nodes, walls, faces, openings, sections, swings, faceMaterials, floorMaterials };
}

const merge = (a: DirtySet | null, b: DirtySet): DirtySet =>
  !a
    ? {
        ...b,
        walls: new Set(b.walls),
        removedWalls: new Set(b.removedWalls),
        nodes: new Set(b.nodes),
      }
    : {
        walls: new Set([...a.walls, ...b.walls]),
        removedWalls: new Set([...a.removedWalls, ...b.removedWalls]),
        nodes: new Set([...a.nodes, ...b.nodes]),
        level: a.level || b.level,
        swings: a.swings || b.swings,
        all: a.all || b.all,
      };

/**
 * Sends dirty walls to the geometry worker and applies the result. While a request is in
 * flight, further changes are merged into one follow-up request instead of queueing.
 */
export function startGeometry(): () => void {
  let worker: Worker | null = null;
  try {
    if (typeof Worker !== 'undefined') {
      worker = new Worker(new URL('../workers/geometry.worker.ts', import.meta.url), {
        type: 'module',
      });
    }
  } catch {
    worker = null;
  }

  let nextId = 1;
  let inFlight: { removed: Set<Id>; since: number } | null = null;
  let pending: { dirty: DirtySet; since: number } | null = null;

  const apply = (res: BuildResponse, removed: Set<Id>, since: number) => {
    if (res.errors.length) console.error('geometry', res.errors);
    meshCache.apply(res, removed);
    useSceneVersion.setState({
      version: meshCache.version,
      lastMeshUpdateMs: performance.now() - since,
    });
  };

  const send = (dirty: DirtySet, since: number) => {
    const p = useProjectStore.getState().project;
    const wallIds = dirty.all ? Object.keys(p.walls) : [...dirty.walls];
    if (dirty.all) meshCache.reset();
    const req: BuildRequest = {
      requestId: nextId++,
      wallIds,
      level: dirty.level || dirty.all,
      swings: dirty.swings || dirty.level || dirty.all,
      scene: sliceOf(p, wallIds),
    };
    const removed = new Set(dirty.removedWalls);
    if (!worker) {
      apply(buildScene(req), removed, since);
      return;
    }
    inFlight = { removed, since };
    worker.postMessage(req);
  };

  if (worker) {
    worker.onmessage = (e: MessageEvent<BuildResponse>) => {
      const done = inFlight;
      inFlight = null;
      if (done) apply(e.data, done.removed, done.since);
      if (pending) {
        const next = pending;
        pending = null;
        send(next.dirty, next.since);
      }
    };
  }

  const handle = () => {
    const { change } = useProjectStore.getState();
    const dirty = change.dirty;
    if (
      !dirty.all &&
      !dirty.level &&
      !dirty.swings &&
      dirty.walls.size === 0 &&
      dirty.removedWalls.size === 0
    )
      return;
    if (inFlight) {
      pending = { dirty: merge(pending?.dirty ?? null, dirty), since: pending?.since ?? change.at };
      return;
    }
    send(dirty, change.at);
  };

  handle();
  let last = useProjectStore.getState().change.version;
  const unsub = useProjectStore.subscribe((s) => {
    if (s.change.version === last) return;
    last = s.change.version;
    handle();
  });
  return () => {
    unsub();
    worker?.terminate();
  };
}
