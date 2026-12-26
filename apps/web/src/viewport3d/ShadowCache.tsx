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
 * them on every change that can alter a shadow: the project, the drag previews of objects and
 * lamps, the quality level and time preview of the UI, the level meshes and the shadow caster
 * choice. Components that change the scene after React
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
      // only what moves a caster or changes a light: a selection, a tool, a guide line or a
      // theme leaves the maps as they are
      useDragStore.subscribe((s, prev) => {
        if (
          s.objectPositions !== prev.objectPositions ||
          s.lightPoses !== prev.lightPoses ||
          s.lightLive !== prev.lightLive
        )
          markShadowsDirty();
      }),
      useUiStore.subscribe((s, prev) => {
        if (
          s.quality !== prev.quality ||
          s.qualityCap !== prev.qualityCap ||
          s.previewDateTime !== prev.previewDateTime
        )
          markShadowsDirty();
      }),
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
