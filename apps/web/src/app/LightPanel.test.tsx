import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createEmptyProject, type Id } from '@rp/schema';
import { addLight } from '../lights/actions';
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

  it('sets the brightness in percent from 0 to 100, one row per drag', () => {
    const id = show('ceiling');
    render(<PropertiesPanel />);
    const rows = store().history.entries.length;
    const slider = screen.getByTestId('light-brightness');
    expect(slider).toHaveValue('80');
    drag(slider, [60, 40, 25]);
    expect(lamp(id).brightness).toBe(0.25);
    expect(store().history.entries.length).toBe(rows + 1);
    drag(slider, [0]);
    expect(lamp(id).brightness).toBe(0);
    expect(screen.getByTestId('light-brightness-value')).toHaveTextContent('0%');
  });

  it('commits a value set without a drag, as a keyboard step does', () => {
    const id = show('ceiling');
    render(<PropertiesPanel />);
    fireEvent.change(screen.getByTestId('light-brightness'), { target: { value: '90' } });
    expect(lamp(id).brightness).toBe(0.9);
  });

  it('clears the preview when a drag ends where it began, and commits nothing', () => {
    const id = show('ceiling');
    render(<PropertiesPanel />);
    const rows = store().history.entries.length;
    const slider = screen.getByTestId('light-brightness');
    fireEvent.input(slider, { target: { value: '55' } });
    expect(useDragStore.getState().lightLive[id]).toEqual({ brightness: 0.55 });
    fireEvent.input(slider, { target: { value: '80' } });
    fireEvent.pointerUp(slider);
    expect(useDragStore.getState().lightLive[id]).toBeUndefined();
    expect(store().history.entries.length).toBe(rows);
    expect(slider).toHaveValue('80');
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

  it('shows the swivel for a wall lamp and a strip only', () => {
    const wall = show('wall', 300, 1800);
    const { rerender } = render(<PropertiesPanel />);
    const yaw = screen.getByTestId('light-yaw');
    expect(yaw).toHaveValue('90');
    fireEvent.focus(yaw);
    fireEvent.change(yaw, { target: { value: '180' } });
    fireEvent.keyDown(yaw, { key: 'Enter' });
    expect(lamp(wall).yaw).toBe(180);
    act(() => useUiStore.getState().select('light', [addLight('floor', 1000, 1000)!]));
    rerender(<PropertiesPanel />);
    expect(screen.queryByTestId('light-yaw')).toBeNull();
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
      d.lights[b]!.brightness = 0.1;
    });
    expect(screen.getByTestId('light-on')).not.toBeChecked();
    expect(lamp(a).on).toBe(false);
  });
});
