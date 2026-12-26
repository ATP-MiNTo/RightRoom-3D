import { cancelAllTools } from '../plan2d/PlanView';
import {
  deleteObjects,
  duplicateObjects,
  groupObjects,
  moveObjects,
  rotateObjects,
  ungroupObjects,
} from '../objects/actions';
import { deleteLights, moveLights, rotateLights } from '../lights/actions';
import { deleteWalls, deleteOpening, previewDeleteWalls } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore, type Tool } from '../store/uiStore';
import { escapeMove3d } from '../store/move3d';
import { cancelActiveDrag } from './drag';
import { askConfirm } from './ask';
import { useLayoutStore } from './layoutStore';
import { currentMakerKeys, useAppView } from './appViewStore';

const TOOL_KEYS: Record<string, Tool> = {
  v: 'select',
  w: 'wall',
  d: 'opening',
  c: 'column',
  b: 'beam',
  s: 'ceiling',
  m: 'measure',
};

/**
 * True for controls that take typed keys. A checkbox does not: it only uses Space, so the other
 * shortcuts keep working while one has focus (the Snap menu's checkboxes, for example).
 */
const isTyping = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null;
  return (
    !!el &&
    ((el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'checkbox') ||
      el.tagName === 'TEXTAREA' ||
      el.tagName === 'SELECT' ||
      el.isContentEditable)
  );
};

/** Esc steps back: part -> object -> its group -> nothing. Returns false when nothing was selected. */
function stepBack(): boolean {
  const ui = useUiStore.getState();
  const sel = ui.selection;
  if (sel.ids.length === 0) return false;
  if (sel.partId) ui.select('object', sel.ids);
  else if (sel.kind === 'object' && sel.ids.length === 1) {
    const o = useProjectStore.getState().project.objects[sel.ids[0]!];
    if (o?.groupId) ui.select('object', [o.groupId]);
    else ui.clearSelection();
  } else ui.clearSelection();
  return true;
}

/**
 * What Escape does, in order: abandon a drag in progress, abandon a 3D move drag or else disarm the
 * object armed for moving in 3D, cancel the tool, step the selection back,
 * and only when none of those had anything to do leave Full screen.
 */
export function escapeKey(): void {
  if (cancelActiveDrag()) return;
  if (escapeMove3d()) return;
  const scoped = useUiStore.getState().ceilingScope !== null;
  if (scoped) useUiStore.getState().setCeilingScope(null);
  const cancelled = cancelAllTools() || scoped;
  const stepped = stepBack();
  if (!cancelled && !stepped) useLayoutStore.getState().leaveFullScreen();
}

function deleteSelectedWalls(ids: readonly string[]): void {
  const remove = () => {
    deleteWalls(ids);
    useUiStore.getState().clearSelection();
  };
  const lost = previewDeleteWalls(ids);
  if (lost.length === 0) {
    remove();
    return;
  }
  const names = lost.map((l) => l.name).join(', ');
  void askConfirm(`Deleting removes ${names} and its objects. Continue?`).then((ok) => {
    // only if the walls are all still there
    const { walls } = useProjectStore.getState().project;
    if (ok && ids.every((id) => walls[id])) remove();
  });
}

const SEPARATOR_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

export function handleKey(e: KeyboardEvent): void {
  if (e.defaultPrevented || isTyping(e.target)) return;
  // A focused divider owns its movement keys; every other key still reaches the shortcuts.
  const el = e.target as HTMLElement | null;
  if (el?.getAttribute?.('role') === 'separator' && SEPARATOR_KEYS.has(e.key)) return;
  // The 3D maker owns the keyboard while it is open; design shortcuts must not touch the project.
  if (useAppView.getState().view === 'maker') {
    currentMakerKeys()?.(e);
    return;
  }
  const ui = useUiStore.getState();
  const store = useProjectStore.getState();
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();

  if (mod && key === 'z') {
    e.preventDefault();
    if (e.shiftKey) store.redo();
    else store.undo();
    return;
  }
  if (mod && key === 'y') {
    e.preventDefault();
    store.redo();
    return;
  }
  const objects = ui.selection.kind === 'object' ? ui.selection.ids : [];
  const lights = ui.selection.kind === 'light' ? ui.selection.ids : [];
  if (mod && key === 'g') {
    e.preventDefault();
    if (e.shiftKey) ungroupObjects(objects);
    else {
      const g = groupObjects(objects);
      if (g) ui.select('object', [g]);
    }
    return;
  }
  if (mod && key === 'd') {
    e.preventDefault();
    if (objects.length) ui.select('object', duplicateObjects(objects));
    return;
  }
  if (mod || e.altKey) return;

  if (key === 'escape') {
    escapeKey();
    return;
  }
  if (key === 'delete' || key === 'backspace') {
    e.preventDefault();
    const sel = ui.selection;
    if (sel.kind === 'object') deleteObjects(sel.ids);
    else if (sel.kind === 'light') {
      if (deleteLights(sel.ids)) ui.clearSelection();
    } else if (sel.kind === 'opening') sel.ids.forEach((id) => deleteOpening(id));
    else if (sel.kind === 'wall') deleteSelectedWalls(sel.ids);
    return;
  }
  if (key === 'r' && objects.length) {
    rotateObjects(objects, e.shiftKey ? -ui.rotationStep : ui.rotationStep);
    return;
  }
  if (key === 'r' && lights.length) {
    rotateLights(lights, e.shiftKey ? -ui.rotationStep : ui.rotationStep);
    return;
  }
  if (key.startsWith('arrow') && (objects.length || lights.length)) {
    e.preventDefault();
    const d = e.shiftKey ? 100 : 10;
    const delta = {
      x: key === 'arrowleft' ? -d : key === 'arrowright' ? d : 0,
      z: key === 'arrowup' ? -d : key === 'arrowdown' ? d : 0,
    };
    if (objects.length) moveObjects(objects, delta, 'Nudge objects');
    else moveLights(lights, delta);
    return;
  }
  const tool = TOOL_KEYS[key];
  if (tool) {
    ui.setTool(tool);
    return;
  }
  const helperKeys: Record<string, keyof typeof ui.helpers> = {
    '1': 'surfaceSnap',
    '2': 'edgeSnap',
    '3': 'alignGuides',
    '4': 'gridSnap',
    '5': 'clearance',
    '6': 'collision',
  };
  const helper = helperKeys[key];
  if (helper) ui.setHelper(helper, !ui.helpers[helper]);
}

let owners = 0;

/** True while the global keydown listener is attached. Test hooks use it as a readiness signal. */
export const shortcutsInstalled = (): boolean => owners > 0;

/** Attaches the listener for the first owner and detaches it when the last owner is gone. */
export function installShortcuts(): () => void {
  if (owners++ === 0) window.addEventListener('keydown', handleKey);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--owners === 0) window.removeEventListener('keydown', handleKey);
  };
}
