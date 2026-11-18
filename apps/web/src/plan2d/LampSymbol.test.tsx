import { beforeEach, describe, expect, it } from 'vitest';
import { act, render } from '@testing-library/react';
import { LIGHT_KINDS, createEmptyProject, type Id } from '@rp/schema';
import { addLight, setLightLength, setLightOn, setLightTilt } from '../lights/actions';
import { drawWall } from '../store/actions';
import { useDragStore } from '../store/dragStore';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { LampSymbol } from './shapes';

const store = () => useProjectStore.getState();

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.getState().clearSelection();
  useDragStore.getState().clear();
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
});

const draw = (id: Id) =>
  render(
    <svg>
      <LampSymbol id={id} />
    </svg>,
  );

describe('LampSymbol', () => {
  it('draws a symbol with data-kind light for every kind', () => {
    for (const kind of LIGHT_KINDS) {
      const id = addLight(kind, 2000, 1800)!;
      const { container, unmount } = draw(id);
      const g = container.querySelector('[data-kind="light"]')!;
      expect(g.getAttribute('data-id'), kind).toBe(id);
      expect(g.querySelectorAll('.lamp').length, kind).toBeGreaterThan(0);
      expect(g.querySelector('.lamp-hit'), kind).not.toBeNull();
      unmount();
    }
  });

  it('is placed at the lamp and turned by its yaw (the plan draws yaw with rotate(-yaw))', () => {
    const id = addLight('wall', 300, 1800)!;
    const { container } = draw(id);
    expect(container.querySelector('[data-kind="light"]')!.getAttribute('transform')).toBe(
      'translate(110 1800) rotate(-90)',
    );
  });

  it('shows on and off, and selection', () => {
    const id = addLight('ceiling', 2000, 1800)!;
    const { container } = draw(id);
    const body = () => container.querySelector('circle.lamp')!;
    expect(body().classList.contains('lamp-on')).toBe(true);
    act(() => {
      setLightOn(id, false);
    });
    expect(body().classList.contains('lamp-off')).toBe(true);
    expect(body().classList.contains('lamp-selected')).toBe(false);
    act(() => useUiStore.getState().select('light', [id]));
    expect(body().classList.contains('lamp-selected')).toBe(true);
  });

  it('reads the drag preview instead of the stored pose', () => {
    const id = addLight('ceiling', 2000, 1800)!;
    const { container } = draw(id);
    act(() =>
      useDragStore
        .getState()
        .setLightPoses({ [id]: { position: { x: 2500, y: 2650, z: 1900 } } }, []),
    );
    expect(container.querySelector('[data-kind="light"]')!.getAttribute('transform')).toBe(
      'translate(2500 1900) rotate(0)',
    );
  });

  it('renders nothing for a lamp that is gone', () => {
    const { container } = draw('nope');
    expect(container.querySelector('[data-kind="light"]')).toBeNull();
  });

  it('shows an orientation tick for every kind and an aim arrow for a spot', () => {
    const floor = addLight('floor', 1000, 1000)!;
    const spot = addLight('spot', 2000, 1000)!;
    const a = draw(floor);
    expect(a.container.querySelectorAll('line.lamp').length).toBeGreaterThan(0);
    expect(a.container.querySelector(`[data-testid="light-aim-${floor}"]`)).toBeNull();
    a.unmount();
    const b = draw(spot);
    const arrow = b.container.querySelector(`[data-testid="light-aim-${spot}"]`)!;
    const straight = arrow.getAttribute('d')!;
    b.unmount();
    act(() => {
      setLightTilt(spot, 60);
    });
    const c = draw(spot);
    // a tilted spot's arrow reaches further than a straight-down one
    expect(
      c.container.querySelector(`[data-testid="light-aim-${spot}"]`)!.getAttribute('d'),
    ).not.toBe(straight);
    c.unmount();
  });

  it('draws a strip at its own length with end handles only while selected', () => {
    const id = addLight('strip', 2000, 1800)!;
    act(() => {
      setLightLength(id, 3000);
    });
    const a = draw(id);
    expect(a.container.querySelector('rect.lamp')!.getAttribute('width')).toBe('3000');
    expect(a.container.querySelectorAll('.lamp-handle')).toHaveLength(0);
    a.unmount();
    act(() => useUiStore.getState().select('light', [id]));
    const b = draw(id);
    const handles = b.container.querySelectorAll('.lamp-handle');
    expect(handles).toHaveLength(2);
    expect([...handles].map((h) => h.getAttribute('data-kind')).sort()).toEqual([
      'stripEndA',
      'stripEndB',
    ]);
    // a stretch in progress redraws at the preview length
    act(() => useDragStore.getState().setLightLive(id, { length: 1500 }));
    expect(b.container.querySelector('rect.lamp')!.getAttribute('width')).toBe('1500');
  });
});
