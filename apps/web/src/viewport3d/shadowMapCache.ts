/**
 * Shadow maps are drawn only when the scene changes, not on every frame. The sun's and moon's
 * shadow cameras are fitted to the plan and the lamps' to their own position, so none of them
 * depends on the view camera: orbiting reuses the stored maps and each orbit frame costs only the
 * camera pass. Anything that changes what casts a shadow calls `markShadowsDirty` (the scene
 * components through `useSceneInvalidate`, and `ShadowCache` on every store change), and the
 * next frame redraws every map once.
 */
interface ShadowMapFlags {
  autoUpdate: boolean;
  needsUpdate: boolean;
}

let target: ShadowMapFlags | null = null;

/** Hands the renderer's shadow map settings over: from now on they redraw only when marked. */
export function attachShadowCache(shadowMap: ShadowMapFlags): () => void {
  target = shadowMap;
  shadowMap.autoUpdate = false;
  shadowMap.needsUpdate = true;
  return () => {
    if (target === shadowMap) target = null;
    shadowMap.autoUpdate = true;
  };
}

/** The next rendered frame redraws every shadow map. */
export function markShadowsDirty(): void {
  if (target) target.needsUpdate = true;
}

/** Whether the next frame will redraw the shadow maps (E2E and tests). */
export const shadowsDirty = (): boolean => target?.needsUpdate ?? false;
