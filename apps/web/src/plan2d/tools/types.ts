import type { ComponentType } from 'react';
import type { Vec2 } from '@rp/schema';

export interface PlanPointer {
  /** Plan position in mm, unsnapped. */
  mm: Vec2;
  /** Screen position inside the plan canvas. */
  px: Vec2;
  /** The nearest SVG element carrying data-kind / data-id. */
  target: { kind: string; id: string } | null;
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  button: number;
}

export interface PlanTool {
  down: (p: PlanPointer) => void;
  move: (p: PlanPointer) => void;
  up: (p: PlanPointer) => void;
  dblclick?: (p: PlanPointer) => void;
  /**
   * Consulted on every mousedown. Return true to preventDefault it, so the canvas does not take
   * focus away from an input the tool keeps armed.
   */
  keepsFocus?: (e: { button: number }) => boolean;
  /** Escape or switching tools. Returns true when something was in progress and has been dropped. */
  cancel: () => boolean;
  Overlay: ComponentType;
}
