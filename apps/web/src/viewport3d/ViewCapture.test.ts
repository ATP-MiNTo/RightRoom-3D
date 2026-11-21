import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RootState } from '@react-three/fiber';
import { LineSegments, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Vector2 } from 'three';
import { CaptureError, lastCapture, viewComposer } from './captureRegistry';
import { CAPTURE_HIDE, captureFrame, SELECTION_TINT } from './ViewCapture';

/** A renderer stand-in that records what the capture did, and a scene with a selection outline. */
function setup({ maxTexture = 8192, clampTo }: { maxTexture?: number; clampTo?: number } = {}) {
  let size = new Vector2(800, 450);
  let ratio = 2;
  const seen: Record<string, unknown> = {};
  const ctx = {
    MAX_VIEWPORT_DIMS: 1,
    MAX_RENDERBUFFER_SIZE: 2,
    drawingBufferWidth: 1600,
    drawingBufferHeight: 900,
    isContextLost: () => false,
    getParameter: (p: number) => (p === 1 ? [16384, 16384] : 16384),
  };
  const canvas = {
    toBlob: (cb: (b: Blob | null) => void, type: string) => {
      seen.toBlobAt = { w: ctx.drawingBufferWidth, h: ctx.drawingBufferHeight, type };
      cb(new Blob(['png']));
    },
  };
  const gl = {
    domElement: canvas,
    capabilities: { maxTextureSize: maxTexture },
    getContext: () => ctx,
    getPixelRatio: () => ratio,
    // like three.js, a new pixel ratio resizes the drawing buffer at the current size
    setPixelRatio: (r: number) => {
      ratio = r;
      const max = clampTo ?? Infinity;
      ctx.drawingBufferWidth = Math.min(max, Math.round(size.x * ratio));
      ctx.drawingBufferHeight = Math.min(max, Math.round(size.y * ratio));
    },
    getSize: (v: Vector2) => v.copy(size),
    setSize: (w: number, h: number) => {
      size = new Vector2(w, h);
      const max = clampTo ?? Infinity;
      ctx.drawingBufferWidth = Math.min(max, Math.round(w * ratio));
      ctx.drawingBufferHeight = Math.min(max, Math.round(h * ratio));
    },
    render: vi.fn(() => {
      seen.renderedOutline = outline.visible;
      seen.renderedTint = tinted.emissiveIntensity;
      seen.aspect = camera.aspect;
    }),
  };
  const scene = new Scene();
  const outline = new LineSegments();
  outline.userData[CAPTURE_HIDE] = true;
  const tinted = new MeshStandardMaterial({ emissiveIntensity: 0.3 });
  tinted.userData[SELECTION_TINT] = true;
  scene.add(outline, new Mesh(undefined, tinted));
  const camera = new PerspectiveCamera(50, 16 / 9);
  const invalidate = vi.fn();
  const state = { gl, scene, camera, invalidate } as unknown as RootState;
  return {
    state,
    gl,
    ctx,
    outline,
    tinted,
    camera,
    invalidate,
    seen,
    size: () => size,
    ratio: () => ratio,
  };
}

afterEach(() => {
  viewComposer.current = null;
  lastCapture.current = null;
});

describe('3D view capture', () => {
  it('renders once at the asked size, without selection helpers, and restores everything', async () => {
    const t = setup();
    const blob = await captureFrame(t.state, 1920, 1080);
    expect(blob).toBeInstanceOf(Blob);
    expect(t.gl.render).toHaveBeenCalledTimes(1);
    expect(t.seen.toBlobAt).toEqual({ w: 1920, h: 1080, type: 'image/png' });
    expect(t.seen.renderedOutline).toBe(false);
    expect(t.seen.renderedTint).toBe(0);
    expect(t.seen.aspect).toBeCloseTo(1920 / 1080);
    // put back
    expect(t.ratio()).toBe(2);
    expect(t.size().toArray()).toEqual([800, 450]);
    expect(t.camera.aspect).toBeCloseTo(16 / 9);
    expect(t.outline.visible).toBe(true);
    expect(t.tinted.emissiveIntensity).toBe(0.3);
    expect(t.invalidate).toHaveBeenCalledTimes(1);
  });

  it("refuses a size over the graphics card's limit without touching the canvas", async () => {
    const t = setup({ maxTexture: 2048 });
    await expect(captureFrame(t.state, 3840, 2160)).rejects.toThrow(CaptureError);
    await expect(captureFrame(t.state, 3840, 2160)).rejects.toThrow('2048 px per side');
    expect(t.gl.render).not.toHaveBeenCalled();
    expect(t.size().toArray()).toEqual([800, 450]);
  });

  it('says so when the browser gives a smaller drawing buffer, and still restores', async () => {
    const t = setup({ clampTo: 2000 });
    await expect(captureFrame(t.state, 3840, 2160)).rejects.toThrow(
      'could only make a 2000 x 2000',
    );
    expect(t.gl.render).not.toHaveBeenCalled();
    expect(t.ratio()).toBe(2);
    expect(t.size().toArray()).toEqual([800, 450]);
    expect(t.outline.visible).toBe(true);
    expect(t.invalidate).toHaveBeenCalled();
  });

  it('reports a lost context', async () => {
    const t = setup();
    t.ctx.isContextLost = () => true;
    await expect(captureFrame(t.state, 1920, 1080)).rejects.toThrow('lost its graphics context');
  });

  it('draws through the effect composer when one is mounted, sized to the capture, then restores it', async () => {
    const t = setup();
    const sizes: [number, number][] = [];
    const composer = {
      setSize: vi.fn((w: number, h: number) => {
        sizes.push([w, h]);
      }),
      render: vi.fn(() => {
        t.seen.composedAt = {
          w: t.ctx.drawingBufferWidth,
          h: t.ctx.drawingBufferHeight,
          aspect: t.camera.aspect,
          outline: t.outline.visible,
        };
      }),
    };
    viewComposer.current = composer;
    await captureFrame(t.state, 1920, 1080);
    expect(t.gl.render).not.toHaveBeenCalled();
    expect(composer.render).toHaveBeenCalledTimes(1);
    expect(t.seen.composedAt).toMatchObject({ w: 1920, h: 1080, outline: false });
    expect((t.seen.composedAt as { aspect: number }).aspect).toBeCloseTo(1920 / 1080);
    expect(t.seen.toBlobAt).toEqual({ w: 1920, h: 1080, type: 'image/png' });
    // sized to the capture, then back to the view's CSS size at its own pixel ratio
    expect(sizes).toEqual([
      [1920, 1080],
      [800, 450],
    ]);
    expect(t.ratio()).toBe(2);
    expect(t.size().toArray()).toEqual([800, 450]);
    expect(t.ctx.drawingBufferWidth).toBe(1600);
    expect(lastCapture.current).toEqual({ width: 1920, height: 1080, composed: true });
  });

  it('records a plain capture when no composer is mounted', async () => {
    const t = setup();
    await captureFrame(t.state, 640, 360);
    expect(lastCapture.current).toEqual({ width: 640, height: 360, composed: false });
  });

  it('pauses the frame guard only while it draws', async () => {
    const guard = await import('../lights/qualityGuard');
    const pause = vi.spyOn(guard, 'pauseQualityGuard');
    const t = setup();
    await captureFrame(t.state, 640, 360);
    expect(pause).toHaveBeenCalledTimes(1);
    pause.mockRestore();
  });
});
