import type { Material, Object3D } from 'three';
import type { Id } from '@rp/schema';
import { useUiStore } from '../store/uiStore';

/**
 * The materials of the compare ghosts (another design of a room drawn over the active one). They
 * are transparent with depth write off, and their opacity follows the compare slider: a slider
 * change writes `opacity` into these materials and asks for one frame, so no geometry or React
 * tree is rebuilt.
 */
export const ghostMaterials = new Set<Material>();

/** The slider's opacity as a material opacity, 0 to 1. */
export const ghostOpacity = (): number => useUiStore.getState().compareOpacity / 100;

/** Makes a material a ghost material: see-through, no depth write, at the slider's opacity. */
export function makeGhost(m: Material): void {
  m.transparent = true;
  m.depthWrite = false;
  m.opacity = ghostOpacity();
  ghostMaterials.add(m);
}

export const releaseGhost = (m: Material): void => void ghostMaterials.delete(m);

/** Writes the slider's opacity into every ghost material; true when any changed. */
export function applyGhostOpacity(opacity: number): boolean {
  let changed = false;
  for (const m of ghostMaterials) {
    if (m.opacity !== opacity) {
      m.opacity = opacity;
      changed = true;
    }
  }
  return changed;
}

/** Ghost render order: after the opaque scene, so a ghost is seen over the active design. */
export const GHOST_RENDER_ORDER = 10;

/** A raycast that never hits: ghosts are not interactive. */
export const noRaycast = (): void => undefined;

/** Live ghost object groups by object id, for the E2E hook only; nothing picks from it. */
export const ghostObjects = new Map<Id, Object3D>();
