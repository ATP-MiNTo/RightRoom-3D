import { useUiStore } from './uiStore';

/**
 * Bookkeeping for moving an object in the 3D view. The viewport registers a function that
 * abandons its drag in progress; Escape reaches it from here without the shortcuts importing
 * the lazy-loaded viewport.
 */
let cancelDrag: (() => void) | null = null;

export function setMoveDragCancel(fn: (() => void) | null): void {
  cancelDrag = fn;
}

/**
 * Escape for 3D moving: first abandon a drag in progress, then disarm the armed object or lamp.
 * Returns true when it did either.
 */
export function escapeMove3d(): boolean {
  if (cancelDrag) {
    const cancel = cancelDrag;
    cancelDrag = null;
    cancel();
    return true;
  }
  const ui = useUiStore.getState();
  if (ui.armedObject) {
    ui.disarmObject();
    return true;
  }
  if (ui.armedLight) {
    ui.disarmLight();
    return true;
  }
  return false;
}
