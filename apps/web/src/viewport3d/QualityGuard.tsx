import { addAfterEffect, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { onRenderedFrame, startQualityGuard } from '../lights/qualityGuard';
import { createFrameBusy } from './frameBusy';

const nextTick = (cb: () => void) => requestAnimationFrame(cb);

/**
 * Feeds the frame guard the time of every rendered frame and whether the renderer was busy (the
 * frame was already requested when the previous one ended). Priority 0, so it never takes over
 * rendering from the canvas or a composer.
 */
export function QualityGuard() {
  const get = useThree((s) => s.get);
  const busy = useMemo(() => createFrameBusy(() => get().internal.frames, nextTick), [get]);
  useEffect(() => startQualityGuard(), []);
  useEffect(() => addAfterEffect(busy.afterRender), [busy]);
  useFrame(() => onRenderedFrame(performance.now(), busy.take()), 0);
  return null;
}
