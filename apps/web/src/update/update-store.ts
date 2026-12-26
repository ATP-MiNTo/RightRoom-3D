import { create } from 'zustand';
import { readLocal, writeLocal } from '../persistence/localPrefs';
import type {
  UpdateEntry,
  UpdateMode,
  UpdateProgress,
  UpdateStateName,
  UpdateWhatsNew,
} from './update-client';

/** Per-device preference: the daily automatic check. */
export const CHECK_DAILY_KEY = 'rp.updateCheck';
/** Per-device: when the last answered check finished, in ms since the epoch. */
export const CHECKED_AT_KEY = 'rp.updateCheckedAt';

export interface UpdateUiState {
  /** `null` until the app has answered once. */
  supported: boolean | null;
  installable: boolean;
  state: UpdateStateName;
  latest: string | null;
  entries: readonly UpdateEntry[];
  mode: UpdateMode | null;
  progress: UpdateProgress | null;
  /** Bytes per second. */
  speed: number;
  /** A short error of the last start, download, save or install try, or ''. */
  message: string;
  /** What the pill shows for a moment after a manual check. */
  flash: 'none' | 'uptodate' | 'failed';
  /** Seconds left before an install. */
  countdown: number | null;
  /** The latest changes are being saved ahead of an install. */
  saving: boolean;
  whatsNew: UpdateWhatsNew | null;
  dialogOpen: boolean;
  checkDaily: boolean;
  setCheckDaily: (on: boolean) => void;
  setDialogOpen: (open: boolean) => void;
}

export const initialUpdateState = () => ({
  supported: null,
  installable: false,
  state: 'idle' as const,
  latest: null,
  entries: [],
  mode: null,
  progress: null,
  speed: 0,
  message: '',
  flash: 'none' as const,
  countdown: null,
  saving: false,
  whatsNew: null,
  dialogOpen: false,
  checkDaily: readLocal(CHECK_DAILY_KEY, (raw) => raw !== 'false', true),
});

/** Desktop only, never persisted as a whole. See docs/features/updates.md. */
export const useUpdate = create<UpdateUiState>((set) => ({
  ...initialUpdateState(),
  setCheckDaily: (on) => {
    writeLocal(CHECK_DAILY_KEY, String(on));
    set({ checkDaily: on });
  },
  setDialogOpen: (open) => set({ dialogOpen: open }),
}));

export const loadCheckedAt = (): number | null =>
  readLocal<number | null>(
    CHECKED_AT_KEY,
    (raw) => {
      const n = Number(raw);
      return Number.isSafeInteger(n) && n > 0 ? n : null;
    },
    null,
  );

export const saveCheckedAt = (at: number): void => {
  writeLocal(CHECKED_AT_KEY, String(at));
};

/** Whole percent, or null while the total is not known. */
export function percentOf(progress: UpdateProgress | null): number | null {
  if (!progress?.total) return null;
  return Math.min(100, Math.floor((progress.done / progress.total) * 100));
}
