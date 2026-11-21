import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { addPreset } from '../objects/actions';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { DEFAULT_COMPARE_OPACITY, useUiStore } from '../store/uiStore';
import { PropertiesPanel } from './PropertiesPanel';
import { PhoneDesigns } from './VariantControls';

const store = () => useProjectStore.getState();
const room = () => store().project.rooms[roomId]!;
const nameOf = (id: string) => store().project.variants[id]!.name;
let roomId: string;

beforeEach(() => {
  store().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ message: '', compare: {}, compareOpacity: DEFAULT_COMPARE_OPACITY });
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
  roomId = Object.keys(store().project.rooms)[0]!;
  useUiStore.getState().select('room', [roomId]);
});

describe('Room panel designs', () => {
  it('lists the designs, adds, switches, duplicates, renames and deletes them', () => {
    addPreset('box', 1000, 1000);
    render(<PropertiesPanel />);
    const select = screen.getByTestId<HTMLSelectElement>('variant-select');
    expect([...select.options].map((o) => o.text)).toEqual(['Design A']);
    expect(screen.getByTestId<HTMLButtonElement>('variant-delete').disabled).toBe(true);

    fireEvent.click(screen.getByTestId('variant-add'));
    expect([...select.options].map((o) => o.text)).toEqual(['Design A', 'Design B']);
    expect(nameOf(room().activeVariantId)).toBe('Design B');
    expect(select.value).toBe(room().activeVariantId);
    expect(screen.getByTestId<HTMLInputElement>('variant-name').value).toBe('Design B');

    fireEvent.change(select, { target: { value: room().variantIds[0] } });
    expect(nameOf(room().activeVariantId)).toBe('Design A');

    fireEvent.click(screen.getByTestId('variant-duplicate'));
    expect(nameOf(room().activeVariantId)).toBe('Design C');
    const copies = Object.values(store().project.objects).filter(
      (o) => o.variantId === room().activeVariantId,
    );
    expect(copies).toHaveLength(1);

    const name = screen.getByTestId<HTMLInputElement>('variant-name');
    fireEvent.focus(name);
    fireEvent.change(name, { target: { value: 'Cosy' } });
    fireEvent.blur(name);
    expect(nameOf(room().activeVariantId)).toBe('Cosy');
    expect([...select.options].map((o) => o.text)).toEqual(['Design A', 'Design B', 'Cosy']);

    fireEvent.click(screen.getByTestId('variant-delete'));
    expect(room().variantIds).toHaveLength(2);
    expect(nameOf(room().activeVariantId)).toBe('Design B');
  });

  it('compare is off by default, picks another design and sets the opacity without a commit', () => {
    render(<PropertiesPanel />);
    const compare = screen.getByTestId<HTMLSelectElement>('compare-with');
    expect([...compare.options].map((o) => o.text)).toEqual(['Off']);
    expect(compare.value).toBe('');
    expect(screen.queryByTestId('compare-opacity')).toBeNull();

    fireEvent.click(screen.getByTestId('variant-add'));
    const a = room().variantIds[0]!;
    expect([...compare.options].map((o) => o.text)).toEqual(['Off', 'Design A']);
    const entries = store().history.entries.length;
    fireEvent.change(compare, { target: { value: a } });
    expect(useUiStore.getState().compare).toEqual({ [roomId]: a });
    const slider = screen.getByTestId<HTMLInputElement>('compare-opacity');
    expect(slider.value).toBe('50');
    expect(screen.getByTestId('compare-opacity-value').textContent).toBe('50%');
    fireEvent.change(slider, { target: { value: '20' } });
    expect(useUiStore.getState().compareOpacity).toBe(20);
    expect(screen.getByTestId('compare-opacity-value').textContent).toBe('20%');
    expect(store().history.entries.length).toBe(entries);

    fireEvent.click(screen.getByTestId('compare-off'));
    expect(useUiStore.getState().compare).toEqual({});
    expect(compare.value).toBe('');
  });

  it('compares the same design in all rooms', () => {
    drawWall({ x: 4100, y: 0 }, { x: 7100, y: 0 }, 100);
    drawWall({ x: 7100, y: 0 }, { x: 7100, y: 3600 }, 100);
    drawWall({ x: 7100, y: 3600 }, { x: 4100, y: 3600 }, 100);
    const other = Object.keys(store().project.rooms).find((id) => id !== roomId)!;
    useUiStore.getState().select('room', [roomId]);
    render(<PropertiesPanel />);
    fireEvent.click(screen.getByTestId('variant-add'));
    // give the other room a Design B too, then return both rooms to Design A
    act(() => useUiStore.getState().select('room', [other]));
    fireEvent.click(screen.getByTestId('variant-add'));
    for (const id of [roomId, other]) {
      act(() => useUiStore.getState().select('room', [id]));
      fireEvent.change(screen.getByTestId('variant-select'), {
        target: { value: store().project.rooms[id]!.variantIds[0] },
      });
    }
    fireEvent.change(screen.getByTestId('compare-with'), {
      target: { value: store().project.rooms[other]!.variantIds[1] },
    });
    fireEvent.click(screen.getByTestId('compare-all-rooms'));
    expect(useUiStore.getState().compare).toEqual({
      [roomId]: store().project.rooms[roomId]!.variantIds[1],
      [other]: store().project.rooms[other]!.variantIds[1],
    });
  });
});

describe('PhoneDesigns', () => {
  it('switches a room design and compares on the phone', () => {
    const { container } = render(<PhoneDesigns />);
    const group = within(container).getByTestId(`phone-room-${roomId}`);
    expect(within(group).getByText('Room 1')).toBeTruthy();
    expect(within(group).queryByTestId(`phone-compare-${roomId}`)).toBeNull();
    act(() => {
      store().commit('Add', (d) => {
        d.variants.vb = { id: 'vb', roomId, name: 'Design B', faceMaterials: {} };
        d.rooms[roomId]!.variantIds.push('vb');
      });
    });
    const select = within(group).getByTestId<HTMLSelectElement>(`phone-design-${roomId}`);
    fireEvent.change(select, { target: { value: 'vb' } });
    expect(room().activeVariantId).toBe('vb');
    const compare = within(group).getByTestId<HTMLSelectElement>(`phone-compare-${roomId}`);
    fireEvent.change(compare, { target: { value: room().variantIds[0] } });
    expect(useUiStore.getState().compare).toEqual({ [roomId]: room().variantIds[0] });
    expect(screen.getByTestId('phone-compare-opacity')).toBeTruthy();
  });

  it('renders nothing without rooms', () => {
    store().loadProject(createEmptyProject('Empty'));
    const { container } = render(<PhoneDesigns />);
    expect(container.textContent).toBe('');
  });
});
