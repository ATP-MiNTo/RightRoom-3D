import { applyPatches, enablePatches, produceWithPatches, type Draft, type Patch } from 'immer';
import { create } from 'zustand';
import { createEmptyProject, type HistoryEntry, type Project } from '@rp/schema';
import { allDirty, computeDirty, type DirtySet } from './dirty';
import { derive, emptyDerived, type Derived } from './derived';
import { HISTORY_CAP, describeEntry, findEntry } from './history';
import { freshJournal, mergeJournal, type Journal } from './journal';
import { reconcile } from './reconcile';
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
    let entries =
      s.history.cursor < s.history.lastSeq
        ? s.history.entries.filter((e) => e.seq <= s.history.cursor)
        : s.history.entries;
    const truncated = s.history.cursor < s.history.lastSeq;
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
    return true;
  },

  undo: () => jump(set, get, get().history.cursor - 1),
  redo: () => jump(set, get, get().history.cursor + 1),
  jumpTo: (seq) => jump(set, get, seq),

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
