/**
 * The mounted 3D view's screenshot function, set by `ViewCapture` inside the Canvas and cleared
 * when it unmounts, so the export dialog can ask for a frame without importing three.js. Null
 * while no 3D view is mounted (the maker is open, or the layout hides the view).
 */
export const viewCapture: {
  capture: ((width: number, height: number) => Promise<Blob>) | null;
} = { capture: null };

/** A screenshot that could not be taken, with a message for the user. */
export class CaptureError extends Error {}

/** What a screenshot needs from the effect composer: resizing its buffers and drawing one frame. */
export interface CaptureComposer {
  /** Sizes the buffers to the renderer's drawing buffer for this CSS size. */
  setSize(width: number, height: number): void;
  render(delta: number): void;
}

/**
 * The effect composer that draws the 3D view (quality 3 and up), set by `AmbientOcclusion` while
 * it is mounted, so a screenshot renders through it and matches the screen. Null at levels 1 and 2.
 */
export const viewComposer: { current: CaptureComposer | null } = { current: null };

/** The last screenshot drawn (test hook): its size and whether it went through the composer. */
export const lastCapture: {
  current: { width: number; height: number; composed: boolean } | null;
} = { current: null };
