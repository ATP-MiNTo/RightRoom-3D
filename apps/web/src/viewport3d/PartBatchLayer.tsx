import { useFrame, useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { partBatches } from './partBatches';
import { useSceneInvalidate } from './ShadowCache';

/**
 * Inside the Canvas: puts the part batches (see partBatches.ts) into the scene and brings them up
 * to date before each frame. A batch change asks for a frame and marks the shadow maps. Renders
 * nothing of its own.
 */
export function PartBatchLayer() {
  const scene = useThree((s) => s.scene);
  const invalidate = useSceneInvalidate();
  useEffect(() => {
    // a stand-in renderer in component tests has no scene
    if (!scene) return;
    scene.add(partBatches.root);
    partBatches.onChange = invalidate;
    return () => {
      scene.remove(partBatches.root);
      partBatches.onChange = () => undefined;
    };
  }, [scene, invalidate]);
  useFrame(() => void partBatches.flush());
  return null;
}
