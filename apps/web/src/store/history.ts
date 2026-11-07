import type { Patch } from 'immer';
import type { HistoryEntry, HistoryTargetKind, Id } from '@rp/schema';

export const HISTORY_CAP = 5000;

interface Log {
  entries: readonly HistoryEntry[];
}

/** The entry with this seq, or undefined when it was never kept or the cap trimmed it. */
export function findEntry(h: Log, seq: number): HistoryEntry | undefined {
  const first = h.entries[0];
  if (!first) return undefined;
  const guess = h.entries[seq - first.seq];
  return guess?.seq === seq ? guess : h.entries.find((e) => e.seq === seq);
}

/** True when undo can run: the entry that undoes the cursor step is still kept. */
export const canUndoAt = (h: Log & { cursor: number }): boolean =>
  h.cursor > 0 && findEntry(h, h.cursor) !== undefined;

const KIND_BY_TABLE: Record<string, HistoryTargetKind> = {
  objects: 'object',
  parts: 'part',
  walls: 'wall',
  openings: 'opening',
  ceilings: 'ceiling',
  rooms: 'room',
  nodes: 'node',
};

/** The patch the entry is described by: the most user-facing entity touched. */
const PRIORITY = ['walls', 'openings', 'objects', 'parts', 'ceilings', 'nodes', 'rooms'];
function primaryPatch(patches: readonly Patch[]): Patch | undefined {
  let best: Patch | undefined;
  let rank = Infinity;
  for (const p of patches) {
    const r = PRIORITY.indexOf(String(p.path[0]));
    if (r !== -1 && r < rank) {
      best = p;
      rank = r;
    }
  }
  return best ?? patches[0];
}

const valueAtPath = (patches: readonly Patch[], path: (string | number)[]): unknown => {
  const hit = patches.find(
    (p) => p.path.length === path.length && p.path.every((s, i) => s === path[i]),
  );
  return hit?.value ?? null;
};

/**
 * Describes a commit from its first patch: which entity changed, which field, and the values
 * before and after. Only JSON-safe values are kept (undefined becomes null).
 */
export function describeEntry(
  projectId: Id,
  seq: number,
  label: string,
  patches: Patch[],
  inverse: Patch[],
): HistoryEntry {
  const first = primaryPatch(patches);
  const table = first?.path[0] as string | undefined;
  const targetKind = (table && KIND_BY_TABLE[table]) || 'project';
  const targetId = first && first.path.length > 1 ? String(first.path[1]) : null;
  const field = first && first.path.length > 2 ? first.path.slice(2).join('.') : null;
  return {
    projectId,
    seq,
    at: new Date().toISOString(),
    label,
    targetKind,
    targetId,
    field,
    before: first ? valueAtPath(inverse, first.path) : null,
    after: first?.value ?? null,
    patches,
    inverse,
  };
}
