import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { beginDrag } from './drag';

const STEP = 16;
const STEP_LARGE = 64;

interface Props {
  /** "vertical" is a vertical bar that moves sideways. */
  orientation: 'vertical' | 'horizontal';
  /** Size of the pane the divider controls, in px. */
  value: number;
  min: number;
  max: number;
  /** Moving right or down shrinks the controlled pane (the pane is after the divider). */
  reverse?: boolean;
  /** Called at most once per animation frame while dragging. */
  onLive: (value: number) => void;
  onCommit: (value: number) => void;
  onReset: () => void;
  label: string;
  testId?: string;
}

export function Splitter({
  orientation,
  value,
  min,
  max,
  reverse = false,
  onLive,
  onCommit,
  onReset,
  label,
  testId,
}: Props) {
  const el = useRef<HTMLDivElement>(null);
  const abort = useRef<(() => void) | null>(null);
  const vertical = orientation === 'vertical';
  const clamp = (v: number) => Math.round(Math.min(Math.max(v, min), max));

  // An unmount mid-drag must not leave a pending frame or the body cursor class behind.
  useEffect(
    () => () => {
      abort.current?.();
      abort.current = null;
    },
    [],
  );

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const startValue = value;
    let wrote = false;
    const at = (dx: number, dy: number) =>
      clamp(startValue + (reverse ? -1 : 1) * (vertical ? dx : dy));
    // Put the pane and the divider back at the start size, but only if a live frame moved them.
    const restore = () => {
      if (!wrote) return;
      onLive(startValue);
      el.current?.setAttribute('aria-valuenow', String(startValue));
    };
    abort.current = beginDrag(e, vertical ? 'resizing-col' : 'resizing-row', {
      live: (dx, dy) => {
        wrote = true;
        const v = at(dx, dy);
        el.current?.setAttribute('aria-valuenow', String(v));
        onLive(v);
      },
      commit: (dx, dy) => {
        const v = at(dx, dy);
        if (v !== startValue) onCommit(v);
        else restore(); // dragged out and back
      },
      cancel: restore,
    });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const sign = reverse ? -1 : 1;
    const step = e.shiftKey ? STEP_LARGE : STEP;
    let next: number;
    if (e.key === 'Home') next = min;
    else if (e.key === 'End') next = max;
    else if (e.key === (vertical ? 'ArrowRight' : 'ArrowDown')) next = value + sign * step;
    else if (e.key === (vertical ? 'ArrowLeft' : 'ArrowUp')) next = value - sign * step;
    else return;
    e.preventDefault();
    e.stopPropagation();
    const v = clamp(next);
    if (v !== value) onCommit(v);
  };

  return (
    <div
      ref={el}
      className={`splitter splitter-${orientation}`}
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      data-testid={testId}
      onPointerDown={onPointerDown}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
    />
  );
}
