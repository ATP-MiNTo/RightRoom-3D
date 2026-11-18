import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createEmptyProject, type Id } from '@rp/schema';
import { addLight } from '../lights/actions';
import { lumensFromSlider, sliderFromLumens } from '../lights/lampLight';
import { drawWall } from '../store/actions';
import { useDragStore } from '../store/dragStore';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { PropertiesPanel } from './PropertiesPanel';

const store = () => useProjectStore.getState();
const lamp = (id: Id) => store().project.lights[id]!;

function show(kind: Parameters<typeof addLight>[0], x = 2000, z = 1800): Id {
  const id = addLight(kind, x, z)!;
  useUiStore.getState().select('light', [id]);
  return id;
}

/** A drag of the slider: live input events, then the browser's change on release. */
function drag(el: HTMLElement, values: number[]) {
  for (const v of values) fireEvent.input(el, { target: { value: String(v) } });
  fireEvent.change(el);
}

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.getState().clearSelection();
  useDragStore.getState().clear();
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
});

describe('LightPanel', () => {
  it('shows the lamp kind read-only, with its hint', () => {
    show('pendant');
    render(<PropertiesPanel />);
    expect(screen.getByTestId('light-panel')).toBeInTheDocument();
    expect(screen.getByTestId('light-kind')).toHaveTextContent('Pendant lamp');
    expect(screen.getByTestId('hint-light-kind')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'About Type' })).toBeInTheDocument();
  });

  it('switches the lamp off and on, one history row each', () => {
    const id = show('ceiling');
    render(<PropertiesPanel />);
    const rows = store().history.entries.length;
    fireEvent.click(screen.getByTestId('light-on'));
    expect(lamp(id).on).toBe(false);
    expect(screen.getByTestId('light-on')).not.toBeChecked();
    fireEvent.click(screen.getByTestId('light-on'));
    expect(lamp(id).on).toBe(true);
    expect(store().history.entries.length).toBe(rows + 2);
  });

  it('lists the four presets and Custom, and a preset sets its temperature', () => {
    const id = show('ceiling');
    render(<PropertiesPanel />);
    const select = screen.getByTestId<HTMLSelectElement>('light-preset');
    expect([...select.options].map((o) => o.textContent)).toEqual([
      'Warm (2700 K)',
      'Day (5000 K)',
      'Cool day (6500 K)',
      'Moon (4100 K, bluish)',
      'Custom',
    ]);
    fireEvent.change(select, { target: { value: 'coolDay' } });
    expect(lamp(id)).toMatchObject({ preset: 'coolDay', kelvin: 6500 });
    expect(screen.getByTestId('light-kelvin')).toHaveValue('6500');
    expect(screen.getByTestId('light-kelvin-value')).toHaveTextContent('6500 K');
  });

  it('previews a temperature while dragging and commits once on release, as Custom', () => {
    const id = show('ceiling');
    render(<PropertiesPanel />);
    const rows = store().history.entries.length;
    const slider = screen.getByTestId('light-kelvin');
    fireEvent.input(slider, { target: { value: '3000' } });
    fireEvent.input(slider, { target: { value: '4200' } });
    // live: the drag store holds the preview, the project is untouched
    expect(useDragStore.getState().lightLive[id]).toEqual({ kelvin: 4200 });
    expect(lamp(id).kelvin).toBe(2700);
    expect(store().history.entries.length).toBe(rows);
    expect(screen.getByTestId('light-kelvin-value')).toHaveTextContent('4200 K');
    fireEvent.change(slider);
    expect(lamp(id)).toMatchObject({ kelvin: 4200, preset: 'custom' });
    expect(store().history.entries.length).toBe(rows + 1);
    expect(useDragStore.getState().lightLive[id]).toBeUndefined();
    expect(screen.getByTestId('light-preset')).toHaveValue('custom');
  });

  it('sets the brightness in lumens on a log slider, one row per drag', () => {
    const id = show('ceiling');
    render(<PropertiesPanel />);
    const rows = store().history.entries.length;
    const slider = screen.getByTestId('light-brightness');
    expect(screen.getByText('Brightness (lm)')).toBeInTheDocument();
    expect(slider).toHaveValue(String(sliderFromLumens(1600)));
    expect(screen.getByTestId('light-brightness-value')).toHaveTextContent('1600 lm');
    drag(slider, [600, 500, 400]);
    expect(lamp(id).lumens).toBe(lumensFromSlider(400));
    expect(store().history.entries.length).toBe(rows + 1);
    drag(slider, [0]);
    expect(lamp(id).lumens).toBe(50);
    expect(screen.getByTestId('light-brightness-value')).toHaveTextContent('50 lm');
    drag(slider, [1000]);
    expect(lamp(id).lumens).toBe(20000);
  });

  it('types the lumens exactly, keeps them whole and in range', () => {
    const id = show('ceiling');
    render(<PropertiesPanel />);
    const field = screen.getByTestId('light-lumens');
    expect(field).toHaveValue('1600');
    const type = (v: string) => {
      fireEvent.focus(field);
      fireEvent.change(field, { target: { value: v } });
      fireEvent.keyDown(field, { key: 'Enter' });
    };
    type('812.4');
    expect(lamp(id).lumens).toBe(812);
    type('99999');
    expect(lamp(id).lumens).toBe(20000);
    type('3');
    expect(lamp(id).lumens).toBe(50);
  });

  it('estimates the lux at the floor and follows the lumens', () => {
    const id = show('ceiling');
    render(<PropertiesPanel />);
    const lux = screen.getByTestId('light-lux');
    expect(lux).toHaveTextContent(/About 18 lux at the floor/);
    expect(lux).toHaveTextContent(/60 W bulb gives about\s+450 lm|60 W bulb 800 lm/);
    act(() => {
      store().commit('Edit', (d) => {
        d.lights[id]!.lumens = 160;
      });
    });
    expect(screen.getByTestId('light-lux')).toHaveTextContent(/About 1\.8 lux/);
  });

  it('commits a value set without a drag, as a keyboard step does', () => {
    const id = show('ceiling');
    render(<PropertiesPanel />);
    fireEvent.change(screen.getByTestId('light-brightness'), { target: { value: '700' } });
    expect(lamp(id).lumens).toBe(lumensFromSlider(700));
  });

  it('clears the preview when a drag ends where it began, and commits nothing', () => {
    const id = show('ceiling');
    render(<PropertiesPanel />);
    const rows = store().history.entries.length;
    const slider = screen.getByTestId('light-brightness');
    const start = String(sliderFromLumens(1600));
    fireEvent.input(slider, { target: { value: '300' } });
    expect(useDragStore.getState().lightLive[id]).toEqual({ lumens: lumensFromSlider(300) });
    fireEvent.input(slider, { target: { value: start } });
    fireEvent.pointerUp(slider);
    expect(useDragStore.getState().lightLive[id]).toBeUndefined();
    expect(store().history.entries.length).toBe(rows);
    expect(slider).toHaveValue(start);
  });

  it('shows the beam angle only for a spot or a pendant, from 10 to 120', () => {
    const spot = show('spot');
    const { unmount } = render(<PropertiesPanel />);
    const beam = screen.getByTestId('light-beam');
    expect(beam).toHaveAttribute('min', '10');
    expect(beam).toHaveAttribute('max', '120');
    expect(beam).toHaveValue('45');
    drag(beam, [70, 80]);
    expect(lamp(spot).beamAngle).toBe(80);
    unmount();
    useUiStore.getState().select('light', [show('pendant')]);
    render(<PropertiesPanel />);
    expect(screen.getByTestId('light-beam')).toHaveValue('90');
    act(() => useUiStore.getState().select('light', [addLight('ceiling', 1000, 1000)!]));
    expect(screen.queryByTestId('light-beam')).toBeNull();
  });

  it('shows a rotation field for every kind, and Direction for a spot', () => {
    const wall = show('wall', 300, 1800);
    const { rerender } = render(<PropertiesPanel />);
    const yaw = screen.getByTestId('light-yaw');
    expect(yaw).toHaveValue('90');
    fireEvent.focus(yaw);
    fireEvent.change(yaw, { target: { value: '180' } });
    fireEvent.keyDown(yaw, { key: 'Enter' });
    expect(lamp(wall).yaw).toBe(180);
    for (const kind of ['floor', 'ceiling', 'pendant', 'table', 'strip'] as const) {
      const id = addLight(kind, 1500, 1500)!;
      act(() => useUiStore.getState().select('light', [id]));
      rerender(<PropertiesPanel />);
      const field = screen.getByTestId('light-yaw');
      expect(screen.getByText('Rotation')).toBeInTheDocument();
      fireEvent.focus(field);
      fireEvent.change(field, { target: { value: '45' } });
      fireEvent.keyDown(field, { key: 'Enter' });
      expect(lamp(id).yaw).toBe(45);
    }
    const spot = addLight('spot', 1500, 1500)!;
    act(() => useUiStore.getState().select('light', [spot]));
    rerender(<PropertiesPanel />);
    expect(screen.getByText('Direction')).toBeInTheDocument();
  });

  it('sets the tilt of a spot only, from 0 to 80, and drops a zero tilt', () => {
    const spot = show('spot');
    const { rerender } = render(<PropertiesPanel />);
    const tilt = screen.getByTestId('light-tilt');
    const type = (v: string) => {
      fireEvent.focus(tilt);
      fireEvent.change(tilt, { target: { value: v } });
      fireEvent.keyDown(tilt, { key: 'Enter' });
    };
    type('35');
    expect(lamp(spot).tilt).toBe(35);
    type('200');
    expect(lamp(spot).tilt).toBe(80);
    type('0');
    expect('tilt' in lamp(spot)).toBe(false);
    act(() => useUiStore.getState().select('light', [addLight('pendant', 1000, 1000)!]));
    rerender(<PropertiesPanel />);
    expect(screen.queryByTestId('light-tilt')).toBeNull();
  });

  it('sets the length of a strip only, keeping its lumens per metre', () => {
    const strip = show('strip');
    const { rerender } = render(<PropertiesPanel />);
    const len = screen.getByTestId('light-length');
    expect(len).toHaveValue('100');
    fireEvent.focus(len);
    fireEvent.change(len, { target: { value: '2.5 m' } });
    fireEvent.keyDown(len, { key: 'Enter' });
    expect(lamp(strip)).toMatchObject({ length: 2500, lumens: 2000 });
    act(() => useUiStore.getState().select('light', [addLight('ceiling', 1000, 1000)!]));
    rerender(<PropertiesPanel />);
    expect(screen.queryByTestId('light-length')).toBeNull();
  });

  it('moves a lamp by typing X, Y and Height, and re-snaps on X and Y', () => {
    const id = show('ceiling', 1000, 1000);
    render(<PropertiesPanel />);
    const type = (testId: string, v: string) => {
      const f = screen.getByTestId(testId);
      fireEvent.focus(f);
      fireEvent.change(f, { target: { value: v } });
      fireEvent.keyDown(f, { key: 'Enter' });
    };
    type('light-x', '2 m');
    expect(lamp(id).position).toMatchObject({ x: 2000, z: 1000 });
    type('light-z', '1.5 m');
    expect(lamp(id).position).toMatchObject({ x: 2000, z: 1500 });
    const hBefore = lamp(id).position.y;
    type('light-height', '2.0 m');
    expect(lamp(id).position).toMatchObject({ x: 2000, y: 2000, z: 1500 });
    expect(hBefore).toBeGreaterThan(2000);
    // a height above the ceiling stays under it
    type('light-height', '9 m');
    expect(lamp(id).position.y).toBeLessThanOrEqual(2700);
  });

  it('snaps a lamp to the ceiling with a button, hidden for a wall lamp', () => {
    const id = show('pendant', 1000, 1000);
    const { rerender } = render(<PropertiesPanel />);
    act(() => {
      store().commit('Edit', (d) => {
        d.lights[id]!.position.y = 900;
      });
    });
    const rows = store().history.entries.length;
    fireEvent.click(screen.getByTestId('light-snap-ceiling'));
    expect(lamp(id).position.y).toBe(2700 - 600);
    expect(store().history.entries.length).toBe(rows + 1);
    expect(store().history.entries.at(-1)?.label).toBe('Snap lamp to ceiling');
    act(() => useUiStore.getState().select('light', [addLight('wall', 300, 1800)!]));
    rerender(<PropertiesPanel />);
    expect(screen.queryByTestId('light-snap-ceiling')).toBeNull();
  });

  it('deletes the lamp and clears the selection', () => {
    const id = show('table');
    render(<PropertiesPanel />);
    fireEvent.click(screen.getByTestId('light-delete'));
    expect(store().project.lights[id]).toBeUndefined();
    expect(useUiStore.getState().selection.kind).toBe('none');
  });

  it('shows a count and a delete button for several lamps', () => {
    const a = addLight('ceiling', 1000, 1000)!;
    const b = addLight('floor', 2000, 2000)!;
    useUiStore.getState().select('light', [a, b]);
    render(<PropertiesPanel />);
    expect(screen.getByText('2 lamps selected')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('light-delete'));
    expect(Object.keys(store().project.lights)).toHaveLength(0);
  });

  it('renders nothing for a lamp that is gone, and follows undo', () => {
    const id = show('ceiling');
    render(<PropertiesPanel />);
    act(() => {
      store().undo();
    });
    expect(store().project.lights[id]).toBeUndefined();
    expect(screen.queryByTestId('light-panel')).toBeNull();
  });

  it('re-renders only for its own lamp', () => {
    const a = show('ceiling');
    const b = addLight('floor', 3000, 2500)!;
    render(<PropertiesPanel />);
    fireEvent.click(screen.getByTestId('light-on'));
    // editing another lamp leaves this one untouched
    store().commit('Edit', (d) => {
      d.lights[b]!.lumens = 100;
    });
    expect(screen.getByTestId('light-on')).not.toBeChecked();
    expect(lamp(a).on).toBe(false);
  });
});
