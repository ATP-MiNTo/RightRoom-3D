import { applyPatches, enablePatches, produceWithPatches, type Draft } from 'immer';
import { create } from 'zustand';
import { createEmptyProject, type HistoryEntry, type Project } from '@rp/schema';
import { allDirty, computeDirty, type DirtySet } from './dirty';
import { derive, emptyDerived, type Derived } from './derived';
import { HISTORY_CAP, describeEntry } from './history';
import { freshJournal, mergeJournal, type Journal } from './journal';
import { reconcile } from './reconcile';

enablePatches();

export type { Journal };
export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

export interface ChangeInfo {
  /** Increments on every change to the scene (commit, undo, redo, load). */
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
    const entry = describeEntry(next.id, seq, label, patches, inverse);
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
      derived: derive(next, s.derived, dirty),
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

  undo: () => step(set, get, -1),
  redo: () => step(set, get, 1),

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

function step(
  set: (partial: Partial<ProjectState>) => void,
  get: () => ProjectState,
  dir: -1 | 1,
): boolean {
  const s = get();
  const { entries, cursor, lastSeq } = s.history;
  const target = dir < 0 ? cursor : cursor + 1;
  if ((dir < 0 && cursor === 0) || (dir > 0 && cursor >= lastSeq)) return false;
  const entry = entries.find((e) => e.seq === target);
  if (!entry) return false;
  const patches = dir < 0 ? entry.inverse : entry.patches;
  const at = performance.now();
  const next = applyPatches(s.project, patches);
  const dirty = computeDirty(s.project, next, patches);
  const newCursor = dir < 0 ? cursor - 1 : cursor + 1;
  set({
    project: next,
    derived: derive(next, s.derived, dirty),
    history: { entries, cursor: newCursor, lastSeq },
    change: { version: s.change.version + 1, dirty, at, kind: dir < 0 ? 'undo' : 'redo' },
    saveStatus: 'unsaved',
  });
  return true;
}

export const getProject = (): Project => useProjectStore.getState().project;
