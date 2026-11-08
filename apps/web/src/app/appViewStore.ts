import { create } from 'zustand';
import type { Id } from '@rp/schema';

/**
 * Which full-window view the shell shows. Not persisted and not part of the project: the project
 * and its history are untouched while the 3D maker is open.
 */
interface AppViewState {
  view: 'design' | 'maker';
  /** The library item the maker is editing; null for a new shape. */
  itemId: Id | null;
  openMaker: (itemId?: Id | null) => void;
  closeMaker: () => void;
}

export const useAppView = create<AppViewState>()((set) => ({
  view: 'design',
  itemId: null,
  openMaker: (itemId = null) => set({ view: 'maker', itemId }),
  closeMaker: () => set({ view: 'design', itemId: null }),
}));

type KeyHandler = (e: KeyboardEvent) => void;
let makerKeys: KeyHandler | null = null;

/**
 * The maker registers its key handler here; the one global listener (`installShortcuts`) hands
 * keys to it while the maker is open. Returns the unregister function.
 */
export function registerMakerKeys(fn: KeyHandler): () => void {
  makerKeys = fn;
  return () => {
    if (makerKeys === fn) makerKeys = null;
  };
}

export const currentMakerKeys = (): KeyHandler | null => makerKeys;
