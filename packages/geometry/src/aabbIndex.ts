import type { Id } from '@rp/schema';

export interface Aabb {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const CELL = 1000;
const cellKey = (cx: number, cy: number): string => `${cx},${cy}`;

/**
 * Uniform grid over plan space (1 m cells). Updating an entry only touches its own cells and
 * a query only visits the cells the query box overlaps, so a drag never scans every object.
 */
export class AabbGridIndex {
  private cells = new Map<string, Set<Id>>();
  private entries = new Map<Id, { box: Aabb; keys: string[] }>();

  get size(): number {
    return this.entries.size;
  }

  private keysFor(b: Aabb): string[] {
    const keys: string[] = [];
    const x0 = Math.floor(b.minX / CELL);
    const x1 = Math.floor(b.maxX / CELL);
    const y0 = Math.floor(b.minY / CELL);
    const y1 = Math.floor(b.maxY / CELL);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) keys.push(cellKey(x, y));
    return keys;
  }

  set(id: Id, box: Aabb): void {
    this.remove(id);
    const keys = this.keysFor(box);
    for (const k of keys) {
      const cell = this.cells.get(k);
      if (cell) cell.add(id);
      else this.cells.set(k, new Set([id]));
    }
    this.entries.set(id, { box, keys });
  }

  remove(id: Id): void {
    const e = this.entries.get(id);
    if (!e) return;
    for (const k of e.keys) {
      const cell = this.cells.get(k);
      if (!cell) continue;
      cell.delete(id);
      if (cell.size === 0) this.cells.delete(k);
    }
    this.entries.delete(id);
  }

  get(id: Id): Aabb | undefined {
    return this.entries.get(id)?.box;
  }

  /** Ids whose box overlaps (or touches) `box`. */
  query(box: Aabb): Id[] {
    const found = new Set<Id>();
    for (const k of this.keysFor(box)) {
      for (const id of this.cells.get(k) ?? []) {
        if (found.has(id)) continue;
        const b = this.entries.get(id)!.box;
        if (b.minX <= box.maxX && box.minX <= b.maxX && b.minY <= box.maxY && box.minY <= b.maxY)
          found.add(id);
      }
    }
    return [...found];
  }

  clear(): void {
    this.cells.clear();
    this.entries.clear();
  }
}
