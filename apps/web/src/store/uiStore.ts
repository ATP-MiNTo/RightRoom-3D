import { create } from 'zustand';
import { DEFAULT_HELPERS, type HelperSettings } from '@rp/geometry';
import type { Id, OpeningKind } from '@rp/schema';
import { loadThemePref, saveThemePref, systemPrefersDark, type ThemePref } from './theme';
import { ceilingHeightError } from './ceilingHeight';
import { readLocal, writeLocal } from '../persistence/localPrefs';

export type Tool = 'select' | 'wall' | 'opening' | 'column' | 'beam' | 'ceiling' | 'measure';
export type RotationStep = 1 | 15 | 90;
export type PropsTab = 'properties' | 'items';

export interface Selection {
  kind: 'none' | 'wall' | 'opening' | 'ceiling' | 'room' | 'object' | 'light';
  ids: Id[];
  /** When drilled into an object, the selected part. */
  partId: Id | null;
}

const HELPERS_KEY = 'rp.helpers';

function loadHelpers(): HelperSettings {
  return readLocal(
    HELPERS_KEY,
    (raw) => ({ ...DEFAULT_HELPERS, ...(JSON.parse(raw) as Partial<HelperSettings>) }),
    DEFAULT_HELPERS,
  );
}

function saveHelpers(h: HelperSettings): void {
  writeLocal(HELPERS_KEY, JSON.stringify(h));
}

const DOOR_SWINGS_KEY = 'rp.doorSwings';

/** The 3D door swing areas are on unless the device turned them off. */
function loadDoorSwings(): boolean {
  return readLocal(DOOR_SWINGS_KEY, (raw) => raw !== 'false', true);
}

const QUALITY_KEY = 'rp.quality';
export type Quality = 1 | 2 | 3 | 4 | 5;
export const DEFAULT_QUALITY: Quality = 3;

export const isQuality = (v: unknown): v is Quality =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5;

/** The render quality level this device chose, 1 to 5; anything else in storage reads as 3. */
function loadQuality(): Quality {
  return readLocal(
    QUALITY_KEY,
    (raw) => {
      const n = Number(raw);
      return isQuality(n) ? n : DEFAULT_QUALITY;
    },
    DEFAULT_QUALITY,
  );
}

export interface UiState {
  tool: Tool;
  selection: Selection;
  /**
   * The object (or group) armed for moving in the 3D view by a double-click. UI only, never
   * saved. Any other selection, or a different tool, disarms it.
   */
  armedObject: Id | null;
  /** Which tab of the side panel shows. UI only, never saved. */
  propsTab: PropsTab;
  helpers: HelperSettings;
  /** Show the translucent door swing areas on the 3D floor (per device). */
  doorSwings: boolean;
  /** Render quality level 1 to 5 (per device). */
  quality: Quality;
  /**
   * The instant the sun and moon are drawn for while the time slider is being dragged. UI only,
   * never saved: the slider commits `site.dateTime` once on release and clears this.
   */
  previewDateTime: string | null;
  /** Drawing grid in mm: 10, 50, 100, or 0 for off. */
  planGrid: 0 | 10 | 50 | 100;
  rotationStep: RotationStep;
  openingKind: OpeningKind;
  ceilingHeight: number;
  /** While set, the ceiling tool draws only inside this room (dimming the others). */
  ceilingScope: Id | null;
  /** Rooms whose panel shows the list of ceiling sections. UI only, never saved. */
  ceilingSectionsOpen: Record<Id, boolean>;
  wallThickness: number;
  message: string;
  /** App colour preference (per device) and the system scheme. The theme is `selectTheme`. */
  themePref: ThemePref;
  systemDark: boolean;
  setTool: (t: Tool) => void;
  select: (kind: Selection['kind'], ids: Id[], partId?: Id | null) => void;
  /** Replaces the selection with all of `ids` in one update, for example a range of rows. */
  selectMany: (kind: Selection['kind'], ids: readonly Id[]) => void;
  toggleSelect: (kind: Selection['kind'], id: Id) => void;
  clearSelection: () => void;
  /** Selects the object and arms it for moving in 3D. */
  armObject: (id: Id) => void;
  disarmObject: () => void;
  setPropsTab: (tab: PropsTab) => void;
  setHelper: <K extends keyof HelperSettings>(key: K, value: HelperSettings[K]) => void;
  setDoorSwings: (on: boolean) => void;
  setQuality: (q: Quality) => void;
  setPreviewDateTime: (iso: string | null) => void;
  setPlanGrid: (g: UiState['planGrid']) => void;
  setRotationStep: (r: RotationStep) => void;
  setOpeningKind: (k: OpeningKind) => void;
  setCeilingHeight: (h: number) => void;
  setCeilingScope: (roomId: Id | null) => void;
  setCeilingSectionsOpen: (roomId: Id, open: boolean) => void;
  setMessage: (m: string) => void;
  setThemePref: (p: ThemePref) => void;
  setSystemDark: (dark: boolean) => void;
}

const none: Selection = { kind: 'none', ids: [], partId: null };

/** The armed object stays armed only while it is the one selected object. */
const armedAfter = (armed: Id | null, selection: Selection): Id | null =>
  armed !== null &&
  selection.kind === 'object' &&
  selection.ids.length === 1 &&
  selection.ids[0] === armed
    ? armed
    : null;

export const useUiStore = create<UiState>()((set, get) => ({
  tool: 'select',
  selection: none,
  armedObject: null,
  propsTab: 'properties',
  helpers: loadHelpers(),
  doorSwings: loadDoorSwings(),
  quality: loadQuality(),
  previewDateTime: null,
  planGrid: 10,
  rotationStep: 15,
  openingKind: 'swingDoor',
  ceilingHeight: 2400,
  ceilingScope: null,
  ceilingSectionsOpen: {},
  wallThickness: 100,
  message: '',
  themePref: loadThemePref(),
  systemDark: systemPrefersDark(),
  setTool: (tool) => set({ tool, ceilingScope: null, armedObject: null }),
  select: (kind, ids, partId = null) => {
    const selection = ids.length ? { kind, ids, partId } : none;
    set({ selection, armedObject: armedAfter(get().armedObject, selection) });
  },
  selectMany: (kind, ids) => {
    const selection: Selection = ids.length ? { kind, ids: [...ids], partId: null } : none;
    set({ selection, armedObject: armedAfter(get().armedObject, selection) });
  },
  toggleSelect: (kind, id) => {
    const cur = get().selection;
    if (cur.kind !== kind) {
      const selection: Selection = { kind, ids: [id], partId: null };
      return set({ selection, armedObject: armedAfter(get().armedObject, selection) });
    }
    const ids = cur.ids.includes(id) ? cur.ids.filter((x) => x !== id) : [...cur.ids, id];
    const selection = ids.length ? { kind, ids, partId: null } : none;
    set({ selection, armedObject: armedAfter(get().armedObject, selection) });
  },
  clearSelection: () => set({ selection: none, armedObject: null }),
  armObject: (id) =>
    set({ selection: { kind: 'object', ids: [id], partId: null }, armedObject: id }),
  disarmObject: () => set({ armedObject: null }),
  setPropsTab: (propsTab) => set({ propsTab }),
  setHelper: (key, value) => {
    const helpers = { ...get().helpers, [key]: value };
    saveHelpers(helpers);
    set({ helpers });
  },
  setDoorSwings: (doorSwings) => {
    writeLocal(DOOR_SWINGS_KEY, String(doorSwings));
    set({ doorSwings });
  },
  setQuality: (quality) => {
    if (!isQuality(quality)) return;
    writeLocal(QUALITY_KEY, String(quality));
    set({ quality });
  },
  setPreviewDateTime: (previewDateTime) => set({ previewDateTime }),
  setPlanGrid: (planGrid) => set({ planGrid }),
  setRotationStep: (rotationStep) => set({ rotationStep }),
  setOpeningKind: (openingKind) => set({ openingKind }),
  setCeilingHeight: (ceilingHeight) => {
    const bad = ceilingHeightError(ceilingHeight);
    if (bad) set({ message: bad });
    else set({ ceilingHeight });
  },
  setCeilingScope: (ceilingScope) => set({ ceilingScope }),
  setCeilingSectionsOpen: (roomId, open) =>
    set((s) => ({ ceilingSectionsOpen: { ...s.ceilingSectionsOpen, [roomId]: open } })),
  setMessage: (message) => set({ message }),
  setThemePref: (themePref) => {
    saveThemePref(themePref);
    set({ themePref });
  },
  setSystemDark: (systemDark) => set({ systemDark }),
}));
