import { useThree, type RootState } from '@react-three/fiber';
import { useEffect } from 'react';
import { PerspectiveCamera, Vector2, type Material, type Object3D } from 'three';
import { pauseQualityGuard } from '../lights/qualityGuard';
import { deviceShotLimit } from '../export/viewShot';
import { CaptureError, lastCapture, viewCapture, viewComposer } from './captureRegistry';

/** `userData` flag on helpers a screenshot leaves out (selection outlines, the beam cone). */
export const CAPTURE_HIDE = 'captureHide';
/** `userData` flag on a material whose emissive glow is only the selection tint. */
export const SELECTION_TINT = 'selectionTint';

/** Hides the selection helpers and tints; returns the function that puts them back. */
function hideSelection(scene: Object3D): () => void {
  const hidden: Object3D[] = [];
  const tinted: { m: Material & { emissiveIntensity: number }; v: number }[] = [];
  scene.traverse((o) => {
    if (o.userData[CAPTURE_HIDE] && o.visible) {
      o.visible = false;
      hidden.push(o);
    }
    const mat = (o as { material?: Material | Material[] }).material;
    for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) {
      const e = m as Material & { emissiveIntensity?: number };
      if (m.userData[SELECTION_TINT] && typeof e.emissiveIntensity === 'number') {
        tinted.push({ m: e as Material & { emissiveIntensity: number }, v: e.emissiveIntensity });
        e.emissiveIntensity = 0;
      }
    }
  });
  return () => {
    for (const o of hidden) o.visible = true;
    for (const t of tinted) t.m.emissiveIntensity = t.v;
  };
}

/**
 * Renders the current view once at `width` x `height` and returns it as a PNG. At quality 3 and
 * up the frame is drawn through the view's effect composer (ambient occlusion, reflections at 4
 * and 5, anti-aliasing), sized to the capture for that one frame, so the PNG matches the screen;
 * at 1 and 2 the renderer draws it. The canvas's pixel ratio, size, the composer's buffers and
 * the camera's aspect are changed for one render and put back before this returns (the PNG is
 * copied from the canvas in the same task, so the resized buffer is never shown), then a normal
 * frame is requested. The frame guard is paused around it.
 */
export function captureFrame(state: RootState, width: number, height: number): Promise<Blob> {
  const { gl, scene, camera } = state;
  const ctx = gl.getContext();
  if (ctx.isContextLost())
    return Promise.reject(
      new CaptureError('The 3D view lost its graphics context. Reload the page and try again.'),
    );
  const viewport = ctx.getParameter(ctx.MAX_VIEWPORT_DIMS) as Int32Array | number[] | null;
  const limit = Math.min(
    gl.capabilities.maxTextureSize,
    Number(ctx.getParameter(ctx.MAX_RENDERBUFFER_SIZE)) || Infinity,
    viewport ? Math.min(viewport[0]!, viewport[1]!) : Infinity,
  );
  const tooBig = deviceShotLimit(width, height, limit);
  if (tooBig) return Promise.reject(new CaptureError(tooBig));

  const ratio = gl.getPixelRatio();
  const size = gl.getSize(new Vector2());
  const perspective = camera instanceof PerspectiveCamera ? camera : null;
  const aspect = perspective?.aspect;
  const composer = viewComposer.current;
  const resume = pauseQualityGuard();
  const show = hideSelection(scene);
  let result: Promise<Blob>;
  try {
    gl.setPixelRatio(1);
    gl.setSize(width, height, false);
    if (ctx.drawingBufferWidth !== width || ctx.drawingBufferHeight !== height)
      throw new CaptureError(
        `The graphics card could only make a ${ctx.drawingBufferWidth} x ${ctx.drawingBufferHeight} image. Choose a smaller size.`,
      );
    if (perspective) {
      perspective.aspect = width / height;
      perspective.updateProjectionMatrix();
    }
    if (composer) {
      composer.setSize(width, height);
      composer.render(0);
    } else gl.render(scene, camera);
    lastCapture.current = { width, height, composed: composer !== null };
    if (ctx.isContextLost())
      throw new CaptureError(
        'The graphics card gave up drawing an image this large. Choose a smaller size.',
      );
    const canvas = gl.domElement;
    result = new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) =>
          b ? resolve(b) : reject(new CaptureError('The browser could not encode the screenshot.')),
        'image/png',
      ),
    );
  } catch (e) {
    result = Promise.reject(
      e instanceof CaptureError
        ? e
        : new CaptureError(
            `The screenshot could not be drawn (${e instanceof Error ? e.message : String(e)}).`,
          ),
    );
  } finally {
    show();
    // the size first, at ratio 1, so the canvas never holds the capture size at the screen's ratio
    gl.setSize(size.x, size.y, false);
    gl.setPixelRatio(ratio);
    if (perspective && aspect !== undefined) {
      perspective.aspect = aspect;
      perspective.updateProjectionMatrix();
    }
    composer?.setSize(size.x, size.y);
    resume();
    state.invalidate();
  }
  return result;
}

/** Inside the Canvas: offers `captureFrame` to the export dialog while the view is mounted. */
export function ViewCapture() {
  const get = useThree((s) => s.get);
  useEffect(() => {
    const capture = (w: number, h: number) => captureFrame(get(), w, h);
    viewCapture.capture = capture;
    return () => {
      if (viewCapture.capture === capture) viewCapture.capture = null;
    };
  }, [get]);
  return null;
}
