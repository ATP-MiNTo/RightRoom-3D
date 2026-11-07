import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';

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

interface Drag {
  start: number;
  startValue: number;
  latest: number;
  frame: number;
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
  const drag = useRef<Drag | null>(null);
  const vertical = orientation === 'vertical';
  const clamp = (v: number) => Math.round(Math.min(Math.max(v, min), max));

  const finish = (commit: boolean) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    cancelAnimationFrame(d.frame);
    document.body.classList.remove('resizing-col', 'resizing-row');
    if (commit && d.latest !== d.startValue) {
      onCommit(d.latest);
      return;
    }
    // Cancelled, or dragged out and back: put the pane and the divider back at the start size.
    onLive(d.startValue);
    el.current?.setAttribute('aria-valuenow', String(d.startValue));
  };

  // An unmount mid-drag must not leave a pending frame or the body cursor class behind.
  useEffect(
    () => () => {
      if (drag.current) cancelAnimationFrame(drag.current.frame);
      drag.current = null;
      document.body.classList.remove('resizing-col', 'resizing-row');
    },
    [],
  );

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = {
      start: vertical ? e.clientX : e.clientY,
      startValue: value,
      latest: value,
      frame: 0,
    };
    document.body.classList.add(vertical ? 'resizing-col' : 'resizing-row');
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const delta = (vertical ? e.clientX : e.clientY) - d.start;
    d.latest = clamp(d.startValue + (reverse ? -delta : delta));
    if (d.frame) return;
    d.frame = requestAnimationFrame(() => {
      d.frame = 0;
      el.current?.setAttribute('aria-valuenow', String(d.latest));
      onLive(d.latest);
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
      onPointerMove={onPointerMove}
      onPointerUp={() => finish(true)}
      onPointerCancel={() => finish(false)}
      onLostPointerCapture={() => finish(false)}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
    />
  );
}
