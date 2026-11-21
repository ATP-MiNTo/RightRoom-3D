import { applyPatches, enablePatches, produceWithPatches, type Draft, type Patch } from 'immer';
import { create } from 'zustand';
import { checkIntegrity, createEmptyProject, type HistoryEntry, type Project } from '@rp/schema';
import { allDirty, computeDirty, type DirtySet } from './dirty';
import { derive, emptyDerived, type Derived } from './derived';
import {
  HISTORY_CAP,
  RESTORE_PREFIX,
  REVERT_PREFIX,
  describeEntry,
  findEntry,
  revertBlocker,
} from './history';
import { freshJournal, mergeJournal, type Journal } from './journal';
import { reconcile, roomsAtRisk } from './reconcile';
import { useUiStore } from './uiStore';

enablePatches();

export type { Journal };
export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

export interface ChangeInfo {
  /** Increments on every change to the scene (commit, undo, redo, jump, load). A jump reports undo or redo. */
  version: number;
  dirty: DirtySet;
  /** performance.now() when the change was applied; used for the wall-edit latency check. */
  at: number;
  kind: 'init' | 'commit' | 'undo' | 'redo' | 'load';
}

export interface ProjectState {
  project: Project;
  derived: Derived;
  history: { entries: HistoryEntry[]; cursor: number; lastSeq: number };
  journal: Journal;
  change: ChangeInfo;
  saveStatus: SaveStatus;
  saveMessage: string;
  commit: (
    label: string,
    recipe: (draft: Draft<Project>) => void,
    opts?: {
      structural?: boolean;
      /**
       * `false` applies the change without a history entry, journal row or redo truncation.
       * Used for housekeeping that is not a user edit, such as syncing library copies on open.
       */
      record?: false;
    },
  ) => boolean;
  undo: () => boolean;
  redo: () => boolean;
  /** Moves to the state after entry `seq` in one step; false when out of range or trimmed. */
  jumpTo: (seq: number) => boolean;
  /**
   * Undoes just entry `seq` as a new entry ("Revert: <label>"). False when the entry is trimmed,
   * in the redo branch, blocked by a later entry (see `revertBlocker`), or would leave the
   * project inconsistent.
   */
  revertEntry: (seq: number) => boolean;
  /**
   * Brings the project back to the state right after entry `seq` (0: before the first entry) as
   * one new entry ("Restore to: <label>"). False unless `seq` is below the cursor and every entry
   * from `seq` up to the cursor is kept.
   */
  restoreTo: (seq: number) => boolean;
  loadProject: (project: Project, entries?: HistoryEntry[], cursor?: number) => void;
  drainJournal: () => Journal;
  setSaveStatus: (status: SaveStatus, message?: string) => void;
}

function initial(project: Project) {
  return {
    project,
    derived: derive(project, emptyDerived(), allDirty()),
    history: { entries: [] as HistoryEntry[], cursor: 0, lastSeq: 0 },
    journal: freshJournal(),
    change: { version: 0, dirty: allDirty(), at: performance.now(), kind: 'init' as const },
    saveStatus: 'saved' as SaveStatus,
    saveMessage: '',
  };
}

export const useProjectStore = create<ProjectState>()((set, get) => ({
  ...initial(createEmptyProject('Untitled')),

  commit: (label, recipe, opts) => {
    const s = get();
    const [next, patches, inverse] = produceWithPatches(s.project, (draft) => {
      recipe(draft);
      if (opts?.structural) reconcile(draft);
    });
    if (patches.length === 0) return false;
    const at = performance.now();
    const dirty = computeDirty(s.project, next, patches);
    if (opts?.record === false) {
      set({
        project: next,
        derived: derive(next, s.derived, dirty),
        change: { version: s.change.version + 1, dirty, at, kind: 'commit' },
        saveStatus: 'unsaved',
      });
      return true;
    }
    recordPatches(set, s, label, next, patches, inverse, at, dirty);
    return true;
  },

  undo: () => jump(set, get, get().history.cursor - 1),
  redo: () => jump(set, get, get().history.cursor + 1),
  jumpTo: (seq) => jump(set, get, seq),

  revertEntry: (seq) => {
    const s = get();
    const h = s.history;
    if (!Number.isInteger(seq) || seq < 1 || seq > h.cursor) return false;
    const entry = findEntry(h, seq);
    if (!entry || revertBlocker(h.entries, seq, h.cursor)) return false;
    let mid: Project;
    try {
      mid = applyPatches(s.project, entry.inverse);
    } catch {
      return false;
    }
    // A wall graph change is reconciled like a structural commit, but never at the cost of a room.
    const structural = entry.inverse.some((p) => STRUCTURAL.has(String(p.path[0])));
    if (structural && roomsAtRisk(mid).length > 0) return false;
    const [next, extra, extraInverse]: readonly [Project, Patch[], Patch[]] = structural
      ? produceWithPatches(mid, (draft) => reconcile(draft))
      : [mid, [], []];
    // Refuse a revert that leaves references the project did not already have (a later entry
    // may point at what the reverted entry created).
    const had = new Set(checkIntegrity(s.project));
    if (checkIntegrity(next).some((problem) => !had.has(problem))) return false;
    const patches = [...entry.inverse, ...extra];
    const inverse = [...extraInverse, ...entry.patches];
    const at = performance.now();
    const dirty = computeDirty(s.project, next, patches);
    recordPatches(set, s, `${REVERT_PREFIX}${entry.label}`, next, patches, inverse, at, dirty);
    return true;
  },

  restoreTo: (seq) => {
    const s = get();
    const h = s.history;
    if (!Number.isInteger(seq) || seq < 0 || seq >= h.cursor) return false;
    const entry = seq === 0 ? undefined : findEntry(h, seq);
    if (seq > 0 && !entry) return false;
    const patches: Patch[] = [];
    const forward: Patch[][] = [];
    for (let k = h.cursor; k > seq; k--) {
      const e = findEntry(h, k);
      if (!e) return false;
      patches.push(...e.inverse);
      forward.push(e.patches);
    }
    // Undoing the restore re-applies the skipped entries in their order.
    const inverse = forward.reverse().flat();
    const at = performance.now();
    const next = applyPatches(s.project, patches);
    const dirty = computeDirty(s.project, next, patches);
    const label = `${RESTORE_PREFIX}${entry ? entry.label : 'Start'}`;
    recordPatches(set, s, label, next, patches, inverse, at, dirty);
    return true;
  },

  loadProject: (project, entries = [], cursor = 0) => {
    const lastSeq = entries.length ? entries[entries.length - 1]!.seq : 0;
    set({
      ...initial(project),
      history: { entries, cursor: Math.min(cursor, lastSeq), lastSeq },
      change: {
        version: get().change.version + 1,
        dirty: allDirty(),
        at: performance.now(),
        kind: 'load',
      },
    });
  },

  drainJournal: () => {
    const j = get().journal;
    set({ journal: freshJournal() });
    return j;
  },

  setSaveStatus: (saveStatus, saveMessage = '') => set({ saveStatus, saveMessage }),
}));

/** Tables whose change can move rooms and ceilings, so a revert reconciles after them. */
const STRUCTURAL = new Set(['walls', 'nodes', 'rooms', 'ceilings']);

/**
 * Records a change as the next entry: derives, describes it, drops the redo branch, caps the log,
 * queues the journal rows and reports it as a commit. Shared by commit, revert and restore.
 */
function recordPatches(
  set: (partial: Partial<ProjectState>) => void,
  s: ProjectState,
  label: string,
  next: Project,
  patches: Patch[],
  inverse: Patch[],
  at: number,
  dirty: DirtySet,
): void {
  const seq = s.history.cursor + 1;
  const derived = derive(next, s.derived, dirty);
  const entry = describeEntry(next.id, seq, label, patches, inverse, {
    before: s.project,
    after: next,
    derivedBefore: s.derived,
    derivedAfter: derived,
    lengthMode: useUiStore.getState().lengthMode,
  });
  // Drop the redo branch, then the oldest entries beyond the cap.
  const truncated = s.history.cursor < s.history.lastSeq;
  let entries = truncated
    ? s.history.entries.filter((e) => e.seq <= s.history.cursor)
    : s.history.entries;
  entries = [...entries, entry];
  if (entries.length > HISTORY_CAP) entries = entries.slice(entries.length - HISTORY_CAP);
  set({
    project: next,
    derived,
    history: { entries, cursor: seq, lastSeq: seq },
    journal: mergeJournal(s.journal, {
      puts: [entry],
      deleteAfter: truncated ? s.history.cursor : null,
    }),
    change: { version: s.change.version + 1, dirty, at, kind: 'commit' },
    saveStatus: 'unsaved',
  });
}

/**
 * Moves the document to the state after entry `target` (0 is the state before the first entry).
 * Going back applies the inverses from the cursor down to target + 1 in order; going forward
 * applies the patches from cursor + 1 up to target. The combined patches get one `computeDirty`,
 * one `derive` and one `set`, and the change is reported as an undo or a redo.
 */
function jump(
  set: (partial: Partial<ProjectState>) => void,
  get: () => ProjectState,
  target: number,
): boolean {
  const s = get();
  const { entries, cursor, lastSeq } = s.history;
  if (!Number.isInteger(target) || target === cursor || target < 0 || target > lastSeq) {
    return false;
  }
  const back = target < cursor;
  const patches: Patch[] = [];
  if (back) {
    for (let seq = cursor; seq > target; seq--) {
      const entry = findEntry(s.history, seq);
      // The cap trimmed the entry that would undo this step.
      if (!entry) return false;
      patches.push(...entry.inverse);
    }
  } else {
    for (let seq = cursor + 1; seq <= target; seq++) {
      const entry = findEntry(s.history, seq);
      if (!entry) return false;
      patches.push(...entry.patches);
    }
  }
  const at = performance.now();
  const next = applyPatches(s.project, patches);
  const dirty = computeDirty(s.project, next, patches);
  set({
    project: next,
    derived: derive(next, s.derived, dirty),
    history: { entries, cursor: target, lastSeq },
    change: { version: s.change.version + 1, dirty, at, kind: back ? 'undo' : 'redo' },
    saveStatus: 'unsaved',
  });
  return true;
}

export const getProject = (): Project => useProjectStore.getState().project;
