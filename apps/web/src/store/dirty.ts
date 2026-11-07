import type { Patch } from 'immer';
import { hasFloorSwing } from '@rp/geometry';
import type { Id, Project, Vec2 } from '@rp/schema';

export interface DirtySet {
  /** Walls whose mesh must be rebuilt. */
  walls: Set<Id>;
  /** Walls that no longer exist. */
  removedWalls: Set<Id>;
  /** Nodes that were added, moved or removed. */
  nodes: Set<Id>;
  /** Floors, ceilings and bulkheads are rebuilt as a unit when anything structural changed. */
  level: boolean;
  /** Everything (project load). */
  all: boolean;
}

export const emptyDirty = (): DirtySet => ({
  walls: new Set(),
  removedWalls: new Set(),
  nodes: new Set(),
  level: false,
  all: false,
});
export const allDirty = (): DirtySet => ({
  walls: new Set(),
  removedWalls: new Set(),
  nodes: new Set(),
  level: true,
  all: true,
});

function wallsByNode(p: Project): Map<Id, Id[]> {
  const m = new Map<Id, Id[]>();
  for (const w of Object.values(p.walls)) {
    for (const n of [w.startNodeId, w.endNodeId]) {
      const list = m.get(n);
      if (list) list.push(w.id);
      else m.set(n, [w.id]);
    }
  }
  return m;
}

/** Wall fields that steer later edits but move nothing by themselves. `faces` is geometry. */
const NON_GEOMETRY_WALL_FIELDS: ReadonlySet<string> = new Set(['grow']);

const bounds = (pts: readonly Vec2[]) => ({
  minX: Math.min(...pts.map((p) => p.x)),
  maxX: Math.max(...pts.map((p) => p.x)),
  minY: Math.min(...pts.map((p) => p.y)),
  maxY: Math.max(...pts.map((p) => p.y)),
});

/**
 * Which walls a set of patches can affect. Node and wall edits dirty the walls around them
 * (joints depend on neighbours), openings dirty their wall, rooms dirty their walls (trim sides),
 * and ceiling edits dirty the walls near the old and new polygon.
 */
export function computeDirty(before: Project, after: Project, patches: readonly Patch[]): DirtySet {
  const d = emptyDirty();
  let nodeIndexBefore: Map<Id, Id[]> | null = null;
  let nodeIndexAfter: Map<Id, Id[]> | null = null;
  const indexBefore = () => (nodeIndexBefore ??= wallsByNode(before));
  const indexAfter = () => (nodeIndexAfter ??= wallsByNode(after));
  const addAtNode = (n: Id) => {
    for (const w of indexBefore().get(n) ?? []) d.walls.add(w);
    for (const w of indexAfter().get(n) ?? []) d.walls.add(w);
  };
  const ceilingBoxes: ReturnType<typeof bounds>[] = [];

  for (const patch of patches) {
    const [table, id] = patch.path as [string, Id | undefined];
    if (!id) {
      // A whole table was replaced.
      if (
        table === 'nodes' ||
        table === 'walls' ||
        table === 'ceilings' ||
        table === 'rooms' ||
        table === 'openings'
      ) {
        d.all = true;
        d.level = true;
      }
      continue;
    }
    switch (table) {
      case 'nodes':
        d.level = true;
        d.nodes.add(id);
        addAtNode(id);
        break;
      case 'walls': {
        if (NON_GEOMETRY_WALL_FIELDS.has(String(patch.path[2]))) break;
        d.level = true;
        d.walls.add(id);
        for (const w of [before.walls[id], after.walls[id]]) {
          if (!w) continue;
          addAtNode(w.startNodeId);
          addAtNode(w.endNodeId);
        }
        break;
      }
      case 'openings': {
        for (const o of [before.openings[id], after.openings[id]]) {
          if (!o) continue;
          d.walls.add(o.wallId);
          // the floor swing sectors are part of the level meshes
          if (hasFloorSwing(o.kind)) d.level = true;
        }
        break;
      }
      case 'rooms': {
        d.level = true;
        for (const r of [before.rooms[id], after.rooms[id]])
          if (r) for (const w of r.wallIds) d.walls.add(w);
        break;
      }
      case 'ceilings': {
        d.level = true;
        for (const c of [before.ceilings[id], after.ceilings[id]])
          if (c) ceilingBoxes.push(bounds(c.polygon));
        break;
      }
      default:
        break;
    }
  }

  if (ceilingBoxes.length) {
    for (const w of Object.values(after.walls)) {
      const a = after.nodes[w.startNodeId]?.pos;
      const b = after.nodes[w.endNodeId]?.pos;
      if (!a || !b) continue;
      const h = w.thickness / 2 + 10;
      const box = {
        minX: Math.min(a.x, b.x) - h,
        maxX: Math.max(a.x, b.x) + h,
        minY: Math.min(a.y, b.y) - h,
        maxY: Math.max(a.y, b.y) + h,
      };
      if (
        ceilingBoxes.some(
          (c) =>
            c.minX <= box.maxX && box.minX <= c.maxX && c.minY <= box.maxY && box.minY <= c.maxY,
        )
      ) {
        d.walls.add(w.id);
      }
    }
  }

  for (const id of [...d.walls]) {
    if (!after.walls[id]) {
      d.walls.delete(id);
      d.removedWalls.add(id);
    }
  }
  for (const id of Object.keys(before.walls)) if (!after.walls[id]) d.removedWalls.add(id);
  return d;
}

export const hasGeometryWork = (d: DirtySet): boolean =>
  d.all || d.level || d.walls.size > 0 || d.removedWalls.size > 0;
