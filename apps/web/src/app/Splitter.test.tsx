import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { addPreset } from '../objects/actions';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { cancelActiveDrag } from './drag';
import { Splitter } from './Splitter';
import { handleKey, installShortcuts } from './shortcuts';

interface Handlers {
  onLive: (v: number) => void;
  onCommit: (v: number) => void;
  onReset: () => void;
}

function setup(props: Partial<React.ComponentProps<typeof Splitter>> = {}) {
  const handlers: Handlers = { onLive: vi.fn(), onCommit: vi.fn(), onReset: vi.fn() };
  render(
    <Splitter
      orientation="vertical"
      label="Resize test"
      testId="sep"
      value={400}
      min={320}
      max={800}
      {...handlers}
      {...props}
    />,
  );
  const sep = screen.getByTestId('sep');
  sep.setPointerCapture = vi.fn();
  return { sep, ...handlers };
}

let frames = new Map<number, FrameRequestCallback>();
const flushFrames = () => {
  const pending = [...frames.values()];
  frames = new Map();
  pending.forEach((cb) => cb(0));
};

beforeEach(() => {
  frames = new Map();
  let next = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.set(++next, cb);
    return next;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.className = '';
});

describe('Splitter aria', () => {
  it('is a focusable separator with orientation, range and label', () => {
    const { sep } = setup();
    expect(sep).toHaveAttribute('role', 'separator');
    expect(sep).toHaveAttribute('aria-orientation', 'vertical');
    expect(sep).toHaveAttribute('aria-valuenow', '400');
    expect(sep).toHaveAttribute('aria-valuemin', '320');
    expect(sep).toHaveAttribute('aria-valuemax', '800');
    expect(sep).toHaveAttribute('aria-label', 'Resize test');
    expect(sep).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('separator', { name: 'Resize test' })).toBe(sep);
  });

  it('reports a horizontal orientation for a horizontal divider', () => {
    const { sep } = setup({ orientation: 'horizontal' });
    expect(sep).toHaveAttribute('aria-orientation', 'horizontal');
  });
});

describe('Splitter pointer drag', () => {
  it('captures the pointer, previews while moving and commits once on release', () => {
    const { sep, onLive, onCommit } = setup({ reverse: true });
    fireEvent.pointerDown(sep, { pointerId: 1, button: 0, clientX: 500 });
    expect(sep.setPointerCapture).toHaveBeenCalledWith(1);
    expect(document.body).toHaveClass('resizing-col');

    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 450 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 420 });
    expect(onLive).not.toHaveBeenCalled();
    flushFrames();
    expect(onLive).toHaveBeenCalledTimes(1);
    expect(onLive).toHaveBeenLastCalledWith(480);
    expect(sep).toHaveAttribute('aria-valuenow', '480');
    expect(onCommit).not.toHaveBeenCalled();

    fireEvent.pointerUp(sep, { pointerId: 1, clientX: 420 });
    flushFrames();
    expect(onLive).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(480);
    expect(document.body).not.toHaveClass('resizing-col');
  });

  it('moves the value with the pointer when not reversed and clamps to the range', () => {
    const { sep, onCommit } = setup({ reverse: false });
    fireEvent.pointerDown(sep, { pointerId: 1, button: 0, clientX: 100 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 1000 });
    fireEvent.pointerUp(sep, { pointerId: 1, clientX: 1000 });
    expect(onCommit).toHaveBeenCalledWith(800);
  });

  it('uses the vertical pointer axis for a horizontal divider', () => {
    const { sep, onCommit } = setup({ orientation: 'horizontal', min: 200, max: 600 });
    expect(document.body).not.toHaveClass('resizing-row');
    fireEvent.pointerDown(sep, { pointerId: 1, button: 0, clientX: 0, clientY: 300 });
    expect(document.body).toHaveClass('resizing-row');
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 90, clientY: 350 });
    fireEvent.pointerUp(sep, { pointerId: 1, clientX: 90, clientY: 350 });
    expect(onCommit).toHaveBeenCalledWith(450);
  });

  it('does not commit a click that never moved', () => {
    const { sep, onCommit } = setup();
    fireEvent.pointerDown(sep, { pointerId: 1, button: 0, clientX: 500 });
    fireEvent.pointerUp(sep, { pointerId: 1, clientX: 500 });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('abandons a cancelled drag, restoring the start size without committing', () => {
    const { sep, onCommit, onLive } = setup();
    fireEvent.pointerDown(sep, { pointerId: 1, button: 0, clientX: 500 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 450 });
    flushFrames();
    expect(sep).toHaveAttribute('aria-valuenow', '350');
    fireEvent.pointerCancel(sep, { pointerId: 1 });
    expect(onCommit).not.toHaveBeenCalled();
    expect(onLive).toHaveBeenLastCalledWith(400);
    expect(sep).toHaveAttribute('aria-valuenow', '400');
    expect(document.body).not.toHaveClass('resizing-col');
  });

  it('restores the start size when the pointer returns to the start before release', () => {
    const { sep, onCommit, onLive } = setup({ value: 400, reverse: false });
    fireEvent.pointerDown(sep, { pointerId: 1, button: 0, clientX: 500 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 550 });
    flushFrames();
    expect(onLive).toHaveBeenLastCalledWith(450);
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 500 });
    fireEvent.pointerUp(sep, { pointerId: 1, clientX: 500 });
    flushFrames();
    expect(onLive).toHaveBeenLastCalledWith(400);
    expect(sep).toHaveAttribute('aria-valuenow', '400');
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('does not touch the pane when a press is released or cancelled without a live frame', () => {
    const { sep, onLive, onCommit } = setup();
    fireEvent.pointerDown(sep, { pointerId: 1, button: 0, clientX: 500 });
    fireEvent.pointerUp(sep, { pointerId: 1, clientX: 500 });
    fireEvent.pointerDown(sep, { pointerId: 2, button: 0, clientX: 500 });
    fireEvent.pointerMove(sep, { pointerId: 2, clientX: 450 });
    fireEvent.pointerCancel(sep, { pointerId: 2 });
    flushFrames();
    expect(onLive).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('is abandoned by cancelActiveDrag (Escape), restoring the start size', () => {
    const { sep, onCommit, onLive } = setup();
    fireEvent.pointerDown(sep, { pointerId: 1, button: 0, clientX: 500 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 450 });
    flushFrames();
    expect(cancelActiveDrag()).toBe(true);
    expect(onLive).toHaveBeenLastCalledWith(400);
    expect(sep).toHaveAttribute('aria-valuenow', '400');
    fireEvent.pointerUp(sep, { pointerId: 1, clientX: 450 });
    expect(onCommit).not.toHaveBeenCalled();
    expect(document.body).not.toHaveClass('resizing-col');
  });

  it('treats a lost pointer capture as a cancel, and ignores it after release', () => {
    const { sep, onCommit, onLive } = setup({ reverse: false });
    fireEvent.pointerDown(sep, { pointerId: 1, button: 0, clientX: 500 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 540 });
    flushFrames();
    fireEvent.lostPointerCapture(sep, { pointerId: 1 });
    expect(onLive).toHaveBeenLastCalledWith(400);
    expect(document.body).not.toHaveClass('resizing-col');

    fireEvent.pointerDown(sep, { pointerId: 2, button: 0, clientX: 500 });
    fireEvent.pointerMove(sep, { pointerId: 2, clientX: 540 });
    fireEvent.pointerUp(sep, { pointerId: 2, clientX: 540 });
    fireEvent.lostPointerCapture(sep, { pointerId: 2 });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(440);
    const liveCalls = vi.mocked(onLive).mock.calls.length;
    flushFrames();
    expect(onLive).toHaveBeenCalledTimes(liveCalls);
  });

  it('leaves no body class and no pending frame when unmounted mid-drag', () => {
    const { sep, onLive } = setup({ reverse: false });
    fireEvent.pointerDown(sep, { pointerId: 1, button: 0, clientX: 500 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 540 });
    expect(document.body).toHaveClass('resizing-col');
    cleanup();
    expect(document.body).not.toHaveClass('resizing-col');
    flushFrames();
    expect(onLive).not.toHaveBeenCalled();
  });

  it('ignores moves when no drag started', () => {
    const { sep, onLive } = setup();
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 450 });
    expect(onLive).not.toHaveBeenCalled();
  });
});

describe('Splitter keyboard', () => {
  it('steps with the arrow keys and takes larger steps with Shift', () => {
    const { sep, onCommit } = setup({ reverse: false });
    fireEvent.keyDown(sep, { key: 'ArrowRight' });
    expect(onCommit).toHaveBeenLastCalledWith(416);
    fireEvent.keyDown(sep, { key: 'ArrowLeft' });
    expect(onCommit).toHaveBeenLastCalledWith(384);
    fireEvent.keyDown(sep, { key: 'ArrowRight', shiftKey: true });
    expect(onCommit).toHaveBeenLastCalledWith(464);
    fireEvent.keyDown(sep, { key: 'ArrowLeft', shiftKey: true });
    expect(onCommit).toHaveBeenLastCalledWith(336);
  });

  it('moves the divider in the arrow direction when the pane is after it', () => {
    const { sep, onCommit } = setup({ reverse: true });
    fireEvent.keyDown(sep, { key: 'ArrowRight' });
    expect(onCommit).toHaveBeenLastCalledWith(384);
    fireEvent.keyDown(sep, { key: 'ArrowLeft' });
    expect(onCommit).toHaveBeenLastCalledWith(416);
  });

  it('uses up and down for a horizontal divider', () => {
    const { sep, onCommit } = setup({ orientation: 'horizontal' });
    fireEvent.keyDown(sep, { key: 'ArrowDown' });
    expect(onCommit).toHaveBeenLastCalledWith(416);
    fireEvent.keyDown(sep, { key: 'ArrowUp' });
    expect(onCommit).toHaveBeenLastCalledWith(384);
  });

  it('clamps steps to the range', () => {
    const { sep, onCommit } = setup({ value: 330, reverse: false });
    fireEvent.keyDown(sep, { key: 'ArrowLeft', shiftKey: true });
    expect(onCommit).toHaveBeenLastCalledWith(320);
  });

  it('jumps to the minimum with Home and the maximum with End', () => {
    const { sep, onCommit } = setup();
    fireEvent.keyDown(sep, { key: 'Home' });
    expect(onCommit).toHaveBeenLastCalledWith(320);
    fireEvent.keyDown(sep, { key: 'End' });
    expect(onCommit).toHaveBeenLastCalledWith(800);
  });

  it('does not commit when a key leaves the value at a limit', () => {
    const atMax = setup({ value: 800, reverse: false });
    fireEvent.keyDown(atMax.sep, { key: 'ArrowRight' });
    fireEvent.keyDown(atMax.sep, { key: 'End' });
    expect(atMax.onCommit).not.toHaveBeenCalled();
    cleanup();
    const atMin = setup({ value: 320 });
    fireEvent.keyDown(atMin.sep, { key: 'Home' });
    expect(atMin.onCommit).not.toHaveBeenCalled();
  });

  it('ignores other keys', () => {
    const { sep, onCommit } = setup();
    fireEvent.keyDown(sep, { key: 'a' });
    fireEvent.keyDown(sep, { key: 'ArrowUp' });
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe('Splitter reset', () => {
  it('resets on double-click', () => {
    const { sep, onReset } = setup();
    fireEvent.doubleClick(sep);
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});

describe('shortcuts guard', () => {
  beforeEach(() => {
    useProjectStore.getState().loadProject(createEmptyProject('Test'));
    drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
    drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
    drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
    drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
  });

  const selectCabinet = () => {
    const id = addPreset('cabinet', 2000, 1800)!;
    useUiStore.getState().select('object', [id]);
    return id;
  };

  it('does not nudge the selected object when an arrow key is pressed on a focused separator', () => {
    const id = selectCabinet();
    const before = { ...useProjectStore.getState().project.objects[id]!.position };
    const stop = installShortcuts();
    const { sep } = setup();
    sep.focus();
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
      fireEvent.keyDown(sep, { key });
      fireEvent.keyDown(sep, { key, shiftKey: true });
    }
    stop();
    expect(useProjectStore.getState().project.objects[id]!.position).toEqual(before);
  });

  it('ignores any key event aimed at a separator, even one that bubbles to the window', () => {
    const id = selectCabinet();
    const before = { ...useProjectStore.getState().project.objects[id]!.position };
    const el = document.createElement('div');
    el.setAttribute('role', 'separator');
    document.body.append(el);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    handleKey({ key: 'ArrowRight', target: el } as unknown as KeyboardEvent);
    el.remove();
    expect(useProjectStore.getState().project.objects[id]!.position).toEqual(before);
  });

  it('lets every non-movement key on a focused separator reach the shortcuts', () => {
    const id = selectCabinet();
    const stop = installShortcuts();
    const { sep } = setup();
    sep.focus();

    useUiStore.getState().setTool('wall');
    fireEvent.keyDown(sep, { key: 'v' });
    expect(useUiStore.getState().tool).toBe('select');

    fireEvent.keyDown(sep, { key: 'Escape' });
    expect(useUiStore.getState().selection.kind).not.toBe('object');

    useUiStore.getState().select('object', [id]);
    fireEvent.keyDown(sep, { key: 'Delete' });
    expect(useProjectStore.getState().project.objects[id]).toBeUndefined();

    fireEvent.keyDown(sep, { key: 'z', ctrlKey: true });
    expect(useProjectStore.getState().project.objects[id]).toBeDefined();
    stop();
  });

  it('still nudges the selected object for an arrow key elsewhere', () => {
    const id = selectCabinet();
    const before = useProjectStore.getState().project.objects[id]!.position.x;
    handleKey({
      key: 'ArrowRight',
      target: document.body,
      preventDefault: () => undefined,
    } as unknown as KeyboardEvent);
    expect(useProjectStore.getState().project.objects[id]!.position.x).toBe(before + 10);
  });
});
