import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { AO_SETTINGS, SSR_SETTINGS, type AoLevel, type SsrLevel } from '../lights/quality';
import { AoComposer } from './aoComposer';
import { viewComposer } from './captureRegistry';
import { aoState } from './lightRegistry';

/**
 * Screen-space ambient occlusion for quality levels that ask for it, and screen-space reflections
 * for the levels in `reflections` (4 and 5). While mounted it draws each frame through an
 * `AoComposer` in place of the renderer's own render (a frame callback with a positive priority
 * does that), so frames still come only when the scene asks for one. It is a separate lazy chunk,
 * so a device on level 1 or 2 never loads it.
 */
export default function AmbientOcclusion({
  level,
  reflections = null,
}: {
  level: Exclude<AoLevel, 'none'>;
  reflections?: SsrLevel | null;
}) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const dpr = useThree((s) => s.viewport.dpr);
  const invalidate = useThree((s) => s.invalidate);
  const get = useThree((s) => s.get);

  const composer = useRef<AoComposer | null>(null);

  // built here rather than during render, so each one is disposed exactly once
  useEffect(() => {
    const c = new AoComposer(
      gl,
      scene,
      camera,
      AO_SETTINGS[level],
      reflections === null ? null : SSR_SETTINGS[reflections],
      () => invalidate(),
    );
    // sized now: the resize effect below runs only when the size or pixel ratio changes, not when
    // a level or camera change builds a new composer
    const { size } = get();
    c.setSize(size.width, size.height);
    composer.current = c;
    // a screenshot draws through the same composer, so the PNG matches the screen
    viewComposer.current = c;
    invalidate();
    return () => {
      composer.current = null;
      if (viewComposer.current === c) viewComposer.current = null;
      aoState.level = 'none';
      aoState.antialias = null;
      aoState.reflections = 'none';
      aoState.reflectionsHalfRes = null;
      c.dispose();
      // the renderer draws the next frame on its own again
      invalidate();
    };
  }, [gl, scene, camera, level, reflections, invalidate, get]);

  useEffect(() => {
    composer.current?.setSize(width, height);
    invalidate();
  }, [width, height, dpr, invalidate]);

  useFrame((state, delta) => {
    const c = composer.current;
    if (!c) {
      state.gl.render(state.scene, state.camera);
      return;
    }
    c.render(delta);
    aoState.level = level;
    aoState.antialias = AO_SETTINGS[level].antialias;
    aoState.reflections = reflections === null ? 'none' : 'ssr';
    aoState.reflectionsHalfRes = reflections === null ? null : SSR_SETTINGS[reflections].halfRes;
  }, 1);

  return null;
}
