import { WalkWorld, walkBlockers, walkMove, type MutableVec2 } from '@rp/geometry';
import type { Project } from '@rp/schema';
import { toMetres } from '@rp/units';
import { EventDispatcher, type Camera } from 'three';
import { useWalkStore } from '../store/walkStore';
import { WALK_EYE_M, type WalkPose } from './cameraRig';

/** Walking speed in mm per second, and how much faster it is with Shift held. */
export const WALK_SPEED = 1400;
export const WALK_FAST = 2.5;
/** Look speed in radians per pixel dragged, and how far the view tilts up or down. */
export const LOOK_SPEED = 0.005;
export const PITCH_LIMIT = (80 * Math.PI) / 180;
/** A frame longer than this (a background tab, a pause) moves no further than this, seconds. */
const MAX_STEP_S = 0.1;

/** The keys that walk, by `KeyboardEvent.code`: forward and right components. */
const MOVE_CODES = [
  'KeyW',
  'ArrowUp',
  'KeyS',
  'ArrowDown',
  'KeyA',
  'ArrowLeft',
  'KeyD',
  'ArrowRight',
];
const FORWARD = [1, 1, -1, -1, 0, 0, 0, 0];
const RIGHT = [0, 0, 0, 0, -1, -1, 1, 1];

/** True for controls that take typed keys, where the walk keys must keep their usual meaning. */
const isTyping = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  return (
    (el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'checkbox') ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    el.isContentEditable
  );
};

type Plan = Pick<Project, 'nodes' | 'walls' | 'openings'>;

/**
 * The walls the walker bumps into for a project, rebuilt only when the nodes, walls or openings
 * change (the project store shares unchanged records between versions).
 */
export class WalkWorldCache {
  private key: [Plan['nodes'], Plan['walls'], Plan['openings']] | null = null;
  private world: WalkWorld | null = null;

  get(p: Plan): WalkWorld {
    const k = this.key;
    if (!this.world || !k || k[0] !== p.nodes || k[1] !== p.walls || k[2] !== p.openings) {
      this.world = new WalkWorld(walkBlockers(p));
      this.key = [p.nodes, p.walls, p.openings];
    }
    return this.world;
  }
}

interface Look {
  pointerId: number;
  x: number;
  y: number;
}

export interface WalkControlsOptions {
  camera: Camera;
  /** The focusable element around the canvas: it takes the pointer and, with focus, the keys. */
  element: HTMLElement;
  invalidate: () => void;
  /** The current plan, read when a step needs the walls. */
  plan: () => Plan;
}

/**
 * The walk camera: the eye at `WALK_EYE_HEIGHT` above the floor, turned by dragging (yaw, and
 * pitch held within `PITCH_LIMIT`), moved by W, A, S, D or the arrow keys while the view has focus
 * or the pointer is over it, and by the on-screen walk buttons. Shift walks faster. Walls hold the
 * eye `WALK_CLEARANCE` away and doors let it through (`walkMove`). A frame loop runs only while a
 * key or button is held; every step asks for one frame, and an `end` event follows the last one.
 * It stands in for the orbit controls as the scene's default controls, so `enabled` switches it
 * off the same way.
 */
export class WalkControls extends EventDispatcher<{ end: object; change: object }> {
  enabled = true;
  yaw = 0;
  pitch = 0;
  /** Where the eye stands, plan mm. */
  readonly pos: MutableVec2 = { x: 0, y: 0 };

  private readonly camera: Camera;
  private readonly element: HTMLElement;
  private readonly invalidate: () => void;
  private readonly plan: () => Plan;
  private readonly worlds = new WalkWorldCache();
  private readonly down = new Uint8Array(MOVE_CODES.length);
  private fast = false;
  private hold = 0;
  private hovered = false;
  private look: Look | null = null;
  private raf = 0;
  private last = 0;
  private unsubscribe: (() => void) | null = null;

  constructor(o: WalkControlsOptions) {
    super();
    this.camera = o.camera;
    this.element = o.element;
    this.invalidate = o.invalidate;
    this.plan = o.plan;
  }

  connect(): void {
    const el = this.element;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerUp);
    el.addEventListener('pointerenter', this.onEnter);
    el.addEventListener('pointerleave', this.onLeave);
    // capture phase, so a walk key never reaches the app's shortcuts (W is the wall tool)
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.release);
    this.hold = useWalkStore.getState().hold;
    this.unsubscribe = useWalkStore.subscribe((s) => {
      this.hold = s.hold;
      if (this.hold !== 0) this.start();
    });
    if (this.hold !== 0) this.start();
  }

  dispose(): void {
    const el = this.element;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerUp);
    el.removeEventListener('pointerenter', this.onEnter);
    el.removeEventListener('pointerleave', this.onLeave);
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.release);
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.release();
    this.stop();
  }

  /** Stands the eye at a plan point (mm), clear of the walls, facing `yaw`, level. */
  place(pose: WalkPose): void {
    walkMove(this.worlds.get(this.plan()), pose, 0, 0, this.pos);
    this.yaw = pose.yaw;
    this.pitch = 0;
    this.apply();
    this.dispatchEvent({ type: 'end' });
  }

  /** Writes the eye position and direction into the camera and asks for a frame. */
  private apply(): void {
    this.camera.position.set(toMetres(this.pos.x), WALK_EYE_M, toMetres(this.pos.y));
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.updateMatrixWorld();
    this.dispatchEvent({ type: 'change' });
    this.invalidate();
  }

  /** Turns the view by a pointer movement in pixels: right turns right, up looks up. */
  turn(dxPx: number, dyPx: number): void {
    this.yaw -= dxPx * LOOK_SPEED;
    this.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, this.pitch - dyPx * LOOK_SPEED));
    this.apply();
  }

  /**
   * Walks for `seconds` along the held directions: `forward` and `right` are -1, 0 or 1 (a
   * diagonal is not faster). Returns whether the eye moved.
   */
  step(forward: number, right: number, seconds: number, fast = false): boolean {
    const len = Math.hypot(forward, right);
    if (len === 0 || seconds <= 0) return false;
    const dist = (WALK_SPEED * (fast ? WALK_FAST : 1) * seconds) / len;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const dx = (-sin * forward + cos * right) * dist;
    const dy = (-cos * forward - sin * right) * dist;
    const x = this.pos.x;
    const y = this.pos.y;
    walkMove(this.worlds.get(this.plan()), this.pos, dx, dy, this.pos);
    if (this.pos.x === x && this.pos.y === y) return false;
    this.apply();
    return true;
  }

  private held(): boolean {
    if (this.hold !== 0) return true;
    for (let i = 0; i < this.down.length; i++) if (this.down[i]) return true;
    return false;
  }

  private start(): void {
    if (this.raf || !this.enabled) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private stop(): void {
    if (!this.raf) return;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private readonly tick = (now: number): void => {
    this.raf = 0;
    if (!this.enabled || !this.held()) {
      this.dispatchEvent({ type: 'end' });
      return;
    }
    const seconds = Math.min(MAX_STEP_S, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    let forward = this.hold;
    let right = 0;
    for (let i = 0; i < MOVE_CODES.length; i++) {
      if (!this.down[i]) continue;
      forward += FORWARD[i]!;
      right += RIGHT[i]!;
    }
    this.step(Math.sign(forward), Math.sign(right), seconds, this.fast);
    this.raf = requestAnimationFrame(this.tick);
  };

  /** Lets go of every key, the look drag and the on-screen buttons' effect on this loop. */
  private readonly release = (): void => {
    this.down.fill(0);
    this.fast = false;
    this.look = null;
  };

  private readonly onEnter = (): void => {
    this.hovered = true;
  };

  private readonly onLeave = (): void => {
    this.hovered = false;
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Shift') {
      this.fast = true;
      return;
    }
    const i = MOVE_CODES.indexOf(e.code);
    if (i < 0 || !this.enabled || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.defaultPrevented || isTyping(e.target)) return;
    if (!this.hovered && !this.element.contains(document.activeElement)) return;
    e.preventDefault();
    this.fast = e.shiftKey;
    this.down[i] = 1;
    this.start();
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    if (e.key === 'Shift') {
      this.fast = false;
      return;
    }
    const i = MOVE_CODES.indexOf(e.code);
    if (i >= 0) this.down[i] = 0;
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (!this.enabled || this.look || !e.isPrimary || e.button !== 0) return;
    this.element.focus({ preventScroll: true });
    this.look = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
    try {
      this.element.setPointerCapture?.(e.pointerId);
    } catch {
      // the pointer is already gone
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    const l = this.look;
    if (!l || e.pointerId !== l.pointerId) return;
    const dx = e.clientX - l.x;
    const dy = e.clientY - l.y;
    l.x = e.clientX;
    l.y = e.clientY;
    if (dx !== 0 || dy !== 0) this.turn(dx, dy);
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (!this.look || e.pointerId !== this.look.pointerId) return;
    this.look = null;
    this.dispatchEvent({ type: 'end' });
  };
}
