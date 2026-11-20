import { describe, expect, it, vi } from 'vitest';
import type { RootState } from '@react-three/fiber';
import { LineSegments, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Vector2 } from 'three';
import { CaptureError } from './captureRegistry';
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
    setPixelRatio: (r: number) => {
      ratio = r;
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
});
