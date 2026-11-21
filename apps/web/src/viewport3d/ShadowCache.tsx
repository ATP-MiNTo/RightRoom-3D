import { useThree } from '@react-three/fiber';
import { useCallback, useEffect } from 'react';
import { useDragStore } from '../store/dragStore';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { useCasterStore } from './casterStore';
import { useSceneVersion } from './geometryClient';
import { attachShadowCache, markShadowsDirty } from './shadowMapCache';

/**
 * Inside the Canvas: switches the renderer to redraw shadow maps only when marked, and marks
 * them on every change of the stores the scene is drawn from (project, drag previews, UI, the
 * level meshes and the shadow caster choice). Components that change the scene after React
 * commits mark them again through `useSceneInvalidate`. Renders nothing.
 */
export function ShadowCache() {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    // a renderer without shadow maps (a stand-in in component tests) has nothing to cache
    if (!gl?.shadowMap) return;
    const detach = attachShadowCache(gl.shadowMap);
    const unsubs = [
      useProjectStore.subscribe(markShadowsDirty),
      useDragStore.subscribe(markShadowsDirty),
      useUiStore.subscribe(markShadowsDirty),
      useSceneVersion.subscribe(markShadowsDirty),
      useCasterStore.subscribe(markShadowsDirty),
    ];
    return () => {
      for (const u of unsubs) u();
      detach();
    };
  }, [gl]);
  return null;
}

/** `invalidate` for a change to what is drawn (not just the camera): the shadow maps redraw too. */
export function useSceneInvalidate(): () => void {
  const invalidate = useThree((s) => s.invalidate);
  return useCallback(() => {
    markShadowsDirty();
    invalidate();
  }, [invalidate]);
}
