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
