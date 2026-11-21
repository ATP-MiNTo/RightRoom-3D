import { create } from 'zustand';
import { DEFAULT_HELPERS, type HelperSettings } from '@rp/geometry';
import type { Id, OpeningKind } from '@rp/schema';
import { loadThemePref, saveThemePref, systemPrefersDark, type ThemePref } from './theme';
import { ceilingHeightError } from './ceilingHeight';
import { readLocal, writeLocal } from '../persistence/localPrefs';

export type Tool = 'select' | 'wall' | 'opening' | 'column' | 'beam' | 'ceiling' | 'measure';
export type RotationStep = 1 | 15 | 90;
export type PropsTab = 'properties' | 'items';
/** What a wall length means when typed and shown: the room-side face, or the centre line. */
export type LengthMode = 'inner' | 'centre';
/** How the 3D view is looked at: orbiting, straight down over the plan, or walking at eye height. */
export type CameraMode = 'orbit' | 'top' | 'walk';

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

const SKY_FOLDED_KEY = 'rp.skyFolded';

/** Whether the sun controls are folded into the toolbar; only the exact text `true` folds them. */
function loadSkyFolded(): boolean {
  return readLocal(SKY_FOLDED_KEY, (raw) => raw === 'true', false);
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

/** Whether this device has a quality level stored, valid or not. */
export function hasStoredQuality(): boolean {
  return readLocal(QUALITY_KEY, () => true, false);
}

const LENGTH_MODE_KEY = 'rp.lengthMode';

/** Lengths are room-side (inner) unless the device chose the centre line. */
function loadLengthMode(): LengthMode {
  return readLocal<LengthMode>(
    LENGTH_MODE_KEY,
    (raw) => (raw === 'centre' ? 'centre' : 'inner'),
    'inner',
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
  /**
   * The lamp armed for moving in the 3D view by a double-click, like `armedObject`. UI only,
   * never saved. Any other selection, or a different tool, disarms it.
   */
  armedLight: Id | null;
  /** Which tab of the side panel shows. UI only, never saved. */
  propsTab: PropsTab;
  helpers: HelperSettings;
  /** Show the translucent door swing areas on the 3D floor (per device). */
  doorSwings: boolean;
  /** The sun controls are folded into the toolbar's Environment Light menu (per device). */
  skyFolded: boolean;
  /** Render quality level 1 to 5 (per device): the user's choice. The renderer uses `selectQuality`. */
  quality: Quality;
  /**
   * The highest level the frame guard allows this session, or null for no cap. UI only, never
   * saved; choosing a level clears it.
   */
  qualityCap: Quality | null;
  /** The level the guard just lowered the view to, while its notice shows. UI only. */
  guardNotice: Quality | null;
  /** The user kept the higher level: the guard stays off for the rest of the session. UI only. */
  guardOff: boolean;
  /** The storage warning was dismissed; it stays hidden for the rest of the session. UI only. */
  storageNoticeDismissed: boolean;
  /**
   * Raised after an export (or a snooze) so the backup reminder and the Projects dialog read the
   * backup dates again without polling. UI only.
   */
  backupCheck: number;
  /**
   * The instant the sun and moon are drawn for while the time slider is being dragged. UI only,
   * never saved: the slider commits `site.dateTime` once on release and clears this.
   */
  previewDateTime: string | null;
  /** Whether wall lengths are room-side or centre-line lengths (per device). */
  lengthMode: LengthMode;
  /** The 3D camera. UI only, never saved, and not kept between page loads. */
  cameraMode: CameraMode;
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
  /** Whether the Materials dialog is open. UI only, never saved. */
  materialsOpen: boolean;
  /**
   * The open calibration popup: the stored original photo to calibrate and, when calibrating an
   * existing photo material again, that material's id. UI only, never saved.
   */
  calibration: { originalAssetId: string; materialId?: Id; name?: string } | null;
  message: string;
  /**
   * Compare mode: per room, the design drawn as a see-through ghost over the active one. UI only,
   * never saved and never in the history; empty means compare is off.
   */
  compare: Record<Id, Id>;
  /** The ghost's opacity in percent, 0 to 100 (default 50). UI only. */
  compareOpacity: number;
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
  /** Selects the lamp and arms it for moving in 3D. */
  armLight: (id: Id) => void;
  disarmLight: () => void;
  setPropsTab: (tab: PropsTab) => void;
  setHelper: <K extends keyof HelperSettings>(key: K, value: HelperSettings[K]) => void;
  setDoorSwings: (on: boolean) => void;
  setSkyFolded: (folded: boolean) => void;
  /** Sets the user's level, stores it and clears the guard's cap and notice. */
  setQuality: (q: Quality) => void;
  /** The frame guard lowers the level in use by one step (never below 1) and shows its notice. */
  lowerQuality: () => void;
  /** Lifts the guard's cap and stops the guard for the rest of the session. */
  keepQuality: () => void;
  dismissGuardNotice: () => void;
  setPreviewDateTime: (iso: string | null) => void;
  setLengthMode: (mode: LengthMode) => void;
  /** Switches the 3D camera. Walking disarms the object or lamp armed for moving in 3D. */
  setCameraMode: (mode: CameraMode) => void;
  setPlanGrid: (g: UiState['planGrid']) => void;
  setRotationStep: (r: RotationStep) => void;
  setOpeningKind: (k: OpeningKind) => void;
  setCeilingHeight: (h: number) => void;
  setCeilingScope: (roomId: Id | null) => void;
  setCeilingSectionsOpen: (roomId: Id, open: boolean) => void;
  setMaterialsOpen: (open: boolean) => void;
  openCalibration: (target: { originalAssetId: string; materialId?: Id; name?: string }) => void;
  closeCalibration: () => void;
  setMessage: (m: string) => void;
  dismissStorageNotice: () => void;
  bumpBackupCheck: () => void;
  /** Compares `variantId` in the room, or stops comparing there with null. */
  setCompare: (roomId: Id, variantId: Id | null) => void;
  /** Replaces every compare choice at once. */
  setCompareMap: (compare: Record<Id, Id>) => void;
  /** Sets the ghost opacity, rounded and clamped to 0..100. */
  setCompareOpacity: (percent: number) => void;
  setThemePref: (p: ThemePref) => void;
  setSystemDark: (dark: boolean) => void;
}

/** The level the renderer uses: the user's choice, lowered to the frame guard's cap if any. */
export const selectQuality = (s: Pick<UiState, 'quality' | 'qualityCap'>): Quality =>
  s.qualityCap !== null && s.qualityCap < s.quality ? s.qualityCap : s.quality;

/** The compare ghost's opacity until the user moves the slider. */
export const DEFAULT_COMPARE_OPACITY = 50;

const none: Selection = { kind: 'none', ids: [], partId: null };

/** The armed object stays armed only while it is the one selected object. */
const armedAfter = (armed: Id | null, selection: Selection): Id | null =>
  armed !== null &&
  selection.kind === 'object' &&
  selection.ids.length === 1 &&
  selection.ids[0] === armed
    ? armed
    : null;

/** The armed lamp stays armed only while it is the one selected lamp. */
const armedLightAfter = (armed: Id | null, selection: Selection): Id | null =>
  armed !== null &&
  selection.kind === 'light' &&
  selection.ids.length === 1 &&
  selection.ids[0] === armed
    ? armed
    : null;

export const useUiStore = create<UiState>()((set, get) => ({
  tool: 'select',
  selection: none,
  armedObject: null,
  armedLight: null,
  propsTab: 'properties',
  helpers: loadHelpers(),
  doorSwings: loadDoorSwings(),
  skyFolded: loadSkyFolded(),
  quality: loadQuality(),
  qualityCap: null,
  guardNotice: null,
  guardOff: false,
  storageNoticeDismissed: false,
  backupCheck: 0,
  previewDateTime: null,
  lengthMode: loadLengthMode(),
  cameraMode: 'orbit',
  planGrid: 10,
  rotationStep: 15,
  openingKind: 'swingDoor',
  ceilingHeight: 2400,
  ceilingScope: null,
  ceilingSectionsOpen: {},
  wallThickness: 100,
  materialsOpen: false,
  calibration: null,
  message: '',
  compare: {},
  compareOpacity: DEFAULT_COMPARE_OPACITY,
  themePref: loadThemePref(),
  systemDark: systemPrefersDark(),
  setTool: (tool) => set({ tool, ceilingScope: null, armedObject: null, armedLight: null }),
  select: (kind, ids, partId = null) => {
    const selection = ids.length ? { kind, ids, partId } : none;
    set({
      selection,
      armedObject: armedAfter(get().armedObject, selection),
      armedLight: armedLightAfter(get().armedLight, selection),
    });
  },
  selectMany: (kind, ids) => {
    const selection: Selection = ids.length ? { kind, ids: [...ids], partId: null } : none;
    set({
      selection,
      armedObject: armedAfter(get().armedObject, selection),
      armedLight: armedLightAfter(get().armedLight, selection),
    });
  },
  toggleSelect: (kind, id) => {
    const cur = get().selection;
    if (cur.kind !== kind) {
      const selection: Selection = { kind, ids: [id], partId: null };
      return set({
        selection,
        armedObject: armedAfter(get().armedObject, selection),
        armedLight: armedLightAfter(get().armedLight, selection),
      });
    }
    const ids = cur.ids.includes(id) ? cur.ids.filter((x) => x !== id) : [...cur.ids, id];
    const selection = ids.length ? { kind, ids, partId: null } : none;
    set({
      selection,
      armedObject: armedAfter(get().armedObject, selection),
      armedLight: armedLightAfter(get().armedLight, selection),
    });
  },
  clearSelection: () => set({ selection: none, armedObject: null, armedLight: null }),
  armObject: (id) =>
    set({
      selection: { kind: 'object', ids: [id], partId: null },
      armedObject: id,
      armedLight: null,
    }),
  disarmObject: () => set({ armedObject: null }),
  armLight: (id) =>
    set({
      selection: { kind: 'light', ids: [id], partId: null },
      armedObject: null,
      armedLight: id,
    }),
  disarmLight: () => set({ armedLight: null }),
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
  setSkyFolded: (skyFolded) => {
    writeLocal(SKY_FOLDED_KEY, String(skyFolded));
    set({ skyFolded });
  },
  setQuality: (quality) => {
    if (!isQuality(quality)) return;
    writeLocal(QUALITY_KEY, String(quality));
    set({ quality, qualityCap: null, guardNotice: null });
  },
  lowerQuality: () => {
    const s = get();
    const now = selectQuality(s);
    if (s.guardOff || now <= 1) return;
    const cap = (now - 1) as Quality;
    set({ qualityCap: cap, guardNotice: cap });
  },
  keepQuality: () => set({ qualityCap: null, guardNotice: null, guardOff: true }),
  dismissGuardNotice: () => set({ guardNotice: null }),
  setPreviewDateTime: (previewDateTime) => set({ previewDateTime }),
  setLengthMode: (lengthMode) => {
    writeLocal(LENGTH_MODE_KEY, lengthMode);
    set({ lengthMode });
  },
  setCameraMode: (cameraMode) =>
    set(
      cameraMode === 'walk' ? { cameraMode, armedObject: null, armedLight: null } : { cameraMode },
    ),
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
  setMaterialsOpen: (materialsOpen) => set({ materialsOpen }),
  openCalibration: (calibration) => set({ calibration }),
  closeCalibration: () => set({ calibration: null }),
  setMessage: (message) => set({ message }),
  dismissStorageNotice: () => set({ storageNoticeDismissed: true }),
  bumpBackupCheck: () => set((s) => ({ backupCheck: s.backupCheck + 1 })),
  setCompare: (roomId, variantId) =>
    set((s) => {
      const compare = { ...s.compare };
      if (variantId === null) delete compare[roomId];
      else compare[roomId] = variantId;
      return { compare };
    }),
  setCompareMap: (compare) => set({ compare: { ...compare } }),
  setCompareOpacity: (percent) => {
    if (!Number.isFinite(percent)) return;
    set({ compareOpacity: Math.min(100, Math.max(0, Math.round(percent))) });
  },
  setThemePref: (themePref) => {
    saveThemePref(themePref);
    set({ themePref });
  },
  setSystemDark: (systemDark) => set({ systemDark }),
}));
