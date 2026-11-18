import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {
  createColorMaterial,
  createDefaultCalibration,
  createEmptyProject,
  faceKey,
} from '@rp/schema';
import { addPreset, groupObjects, updateObject } from '../objects/actions';
import { addCeilingRect, drawWall } from '../store/actions';
import { useMaterials } from '../store/materialStore';
import { useProjectStore } from '../store/projectStore';
import { MIXED_MATERIAL } from '../store/surfaceMaterials';
import { useUiStore } from '../store/uiStore';
import { MaterialPicker } from './MaterialPicker';
import { PropertiesPanel } from './PropertiesPanel';

const store = () => useProjectStore.getState();
const project = () => store().project;

const LIBRARY = [
  createColorMaterial('m-sage', 'Sage paint', '#8a9a5b'),
  createColorMaterial('m-brick', 'Brick', '#a04030'),
  createColorMaterial('m-aqua', 'Aqua', '#30a0c0'),
];

beforeEach(() => {
  useMaterials.getState().set(LIBRARY);
  useUiStore.setState({ materialsOpen: false, message: '' });
});
afterEach(cleanup);

const choose = (testId: string, value: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });
const optionNames = (select: HTMLElement) =>
  within(select)
    .getAllByRole('option')
    .map((o) => o.textContent);

describe('MaterialPicker', () => {
  it('lists None / default first and the library materials by name', () => {
    render(<MaterialPicker id="p" label="Material" value={undefined} onChange={() => {}} />);
    expect(optionNames(screen.getByTestId('p'))).toEqual([
      'None / default',
      'Aqua',
      'Brick',
      'Sage paint',
    ]);
    expect(screen.getByLabelText('Material')).toBe(screen.getByTestId('p'));
    expect(screen.getByTestId('p')).toHaveValue('');
  });

  it('shows a swatch in the colour of the chosen material, hatched for none', () => {
    const { rerender } = render(
      <MaterialPicker id="p" label="Material" value={undefined} onChange={() => {}} />,
    );
    expect(screen.getByTestId('p-swatch').className).toContain('swatch-none');
    rerender(<MaterialPicker id="p" label="Material" value="m-sage" onChange={() => {}} />);
    expect(screen.getByTestId('p')).toHaveValue('m-sage');
    expect(screen.getByTestId('p-swatch').style.background).toBe('rgb(138, 154, 91)');
  });

  it('shows a photo material with the flat fallback swatch', () => {
    useMaterials.getState().set([
      {
        id: 'ph',
        name: 'Tile',
        roughness: 0.3,
        source: {
          kind: 'photo',
          originalAssetId: 'a',
          albedoAssetId: 'b',
          realSize: { w: 600, h: 600 },
          tiling: 'repeat',
          calibration: createDefaultCalibration(),
        },
      },
    ]);
    render(<MaterialPicker id="p" label="Material" value="ph" onChange={() => {}} />);
    expect(screen.getByTestId('p-swatch').style.background).toBe('rgb(204, 204, 204)');
  });

  it('reports the chosen id, and null for None / default', () => {
    const onChange = vi.fn();
    render(<MaterialPicker id="p" label="Material" value="m-sage" onChange={onChange} />);
    choose('p', 'm-brick');
    expect(onChange).toHaveBeenLastCalledWith('m-brick');
    choose('p', '');
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('keeps an applied material that was deleted from the library visible', () => {
    render(<MaterialPicker id="p" label="Material" value="gone" onChange={() => {}} />);
    expect(screen.getByTestId('p')).toHaveValue('gone');
    expect(optionNames(screen.getByTestId('p'))).toContain('Deleted material (default colour)');
  });

  it('shows Mixed, disabled, when parts differ', () => {
    render(<MaterialPicker id="p" label="Material" value={MIXED_MATERIAL} onChange={() => {}} />);
    const mixed = within(screen.getByTestId('p')).getByRole('option', { name: 'Mixed' });
    expect(mixed).toBeDisabled();
    expect(screen.getByTestId('p')).toHaveValue(MIXED_MATERIAL);
  });

  it('can be disabled with a note', () => {
    render(
      <MaterialPicker
        id="p"
        label="Material"
        value={undefined}
        onChange={() => {}}
        disabled
        note="Nope"
      />,
    );
    expect(screen.getByTestId('p')).toBeDisabled();
    expect(screen.getByText('Nope')).toBeTruthy();
  });

  it('opens the Materials dialog from the Manage materials link', () => {
    render(<MaterialPicker id="p" label="Material" value={undefined} onChange={() => {}} />);
    fireEvent.click(screen.getByText('Manage materials'));
    expect(useUiStore.getState().materialsOpen).toBe(true);
  });

  it('follows the library when a material is added or renamed', () => {
    render(<MaterialPicker id="p" label="Material" value={undefined} onChange={() => {}} />);
    act(() =>
      useMaterials.getState().set([...LIBRARY, createColorMaterial('m-z', 'Zinc', '#999999')]),
    );
    expect(optionNames(screen.getByTestId('p'))).toContain('Zinc');
  });
});

function room() {
  store().loadProject(createEmptyProject('Test'));
  drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
  drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
  drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
  drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
  return Object.keys(project().rooms)[0]!;
}
const variant = () => Object.values(project().variants)[0]!;
const lastLabel = () => store().history.entries.at(-1)!.label;

describe('wall panel', () => {
  it('picks a material for each face that looks into a room', () => {
    room();
    const wall = Object.values(project().walls).find(
      (w) => project().nodes[w.startNodeId]!.pos.y === 0,
    )!;
    useUiStore.getState().select('wall', [wall.id]);
    render(<PropertiesPanel />);
    // the top wall looks into the room on its right face; the left face is outside
    expect(screen.getByTestId('face-material-left')).toBeDisabled();
    expect(screen.getByText(/outside every room cannot take a material/)).toBeTruthy();
    expect(screen.getByTestId('face-material-right')).not.toBeDisabled();
    choose('face-material-right', 'm-sage');
    expect(variant().faceMaterials).toEqual({ [faceKey(wall.id, 'right')]: 'm-sage' });
    expect(lastLabel()).toBe('Set wall material');
    expect(screen.getByTestId('face-material-right')).toHaveValue('m-sage');
    choose('face-material-right', '');
    expect(variant().faceMaterials).toEqual({});
  });
});

describe('room panel', () => {
  it('sets the floor and, with one commit, every inner face', () => {
    const roomId = room();
    useUiStore.getState().select('room', [roomId]);
    render(<PropertiesPanel />);
    choose('floor-material', 'm-brick');
    expect(variant().floorMaterialId).toBe('m-brick');
    expect(lastLabel()).toBe('Set floor material');
    const entries = store().history.entries.length;
    choose('room-walls-material', 'm-aqua');
    expect(store().history.entries).toHaveLength(entries + 1);
    expect(Object.keys(variant().faceMaterials)).toHaveLength(4);
    expect(screen.getByTestId('room-walls-material')).toHaveValue('m-aqua');
    // one face differs: the picker shows Mixed
    const wall = Object.values(project().walls)[0]!;
    act(() => {
      const key = Object.keys(variant().faceMaterials).find((k) => k.startsWith(wall.id))!;
      store().commit('Change one face', (d) => {
        d.variants[variant().id]!.faceMaterials[key] = 'm-sage';
      });
    });
    expect(screen.getByTestId('room-walls-material')).toHaveValue(MIXED_MATERIAL);
  });
});

describe('ceiling panel', () => {
  it('sets the material of the section', () => {
    room();
    addCeilingRect({ x: 100, y: 100 }, { x: 1100, y: 1100 }, 2400);
    const id = Object.keys(project().ceilings)[0]!;
    useUiStore.getState().select('ceiling', [id]);
    render(<PropertiesPanel />);
    choose('ceiling-material', 'm-aqua');
    expect(project().ceilings[id]!.materialId).toBe('m-aqua');
    expect(lastLabel()).toBe('Set ceiling material');
  });
});

describe('object panels', () => {
  it('applies to the whole object and then to one part', () => {
    room();
    const id = addPreset('cabinet', 2000, 1800)!;
    const parts = project().objects[id]!.partIds;
    useUiStore.getState().select('object', [id]);
    render(<PropertiesPanel />);
    choose('object-material', 'm-brick');
    for (const pid of parts) expect(project().parts[pid]!.materialId).toBe('m-brick');
    expect(lastLabel()).toBe('Set object material');

    act(() => useUiStore.getState().select('object', [id], parts[0]));
    choose('part-material', 'm-aqua');
    expect(project().parts[parts[0]!]!.materialId).toBe('m-aqua');
    expect(project().parts[parts[1]!]!.materialId).toBe('m-brick');
    expect(lastLabel()).toBe('Set part material');
    expect(screen.getByTestId('object-material')).toHaveValue(MIXED_MATERIAL);
  });

  it('disables the pickers for an imported model', () => {
    room();
    const id = addPreset('box', 2000, 1800)!;
    const pid = project().objects[id]!.partIds[0]!;
    store().commit('Make mesh', (d) => {
      d.parts[pid]!.shape = { kind: 'mesh', assetId: 'a', size: { x: 100, y: 100, z: 100 } };
    });
    useUiStore.getState().select('object', [id], pid);
    render(<PropertiesPanel />);
    expect(screen.getByTestId('object-material')).toBeDisabled();
    expect(screen.getByTestId('part-material')).toBeDisabled();
  });

  it('applies to all selected objects in one commit', () => {
    room();
    const a = addPreset('box', 1000, 1000)!;
    const b = addPreset('box', 3000, 2500)!;
    useUiStore.getState().selectMany('object', [a, b]);
    render(<PropertiesPanel />);
    const entries = store().history.entries.length;
    choose('multi-material', 'm-sage');
    expect(store().history.entries).toHaveLength(entries + 1);
    for (const id of [a, b]) {
      const pid = project().objects[id]!.partIds[0]!;
      expect(project().parts[pid]!.materialId).toBe('m-sage');
    }
  });

  it('applies to the members of a group', () => {
    room();
    const a = addPreset('box', 1000, 1000)!;
    const b = addPreset('box', 1500, 1000)!;
    const group = groupObjects([a, b])!;
    useUiStore.getState().select('object', [group]);
    render(<PropertiesPanel />);
    choose('object-material', 'm-sage');
    expect(project().parts[project().objects[a]!.partIds[0]!]!.materialId).toBe('m-sage');
    expect(project().parts[project().objects[b]!.partIds[0]!]!.materialId).toBe('m-sage');
  });

  it('keeps a locked object unchanged and says why', () => {
    room();
    const id = addPreset('box', 2000, 1800)!;
    updateObject(id, { locked: true });
    useUiStore.getState().select('object', [id]);
    render(<PropertiesPanel />);
    choose('object-material', 'm-sage');
    expect(project().parts[project().objects[id]!.partIds[0]!]!.materialId).toBeUndefined();
    expect(useUiStore.getState().message).toBe('This object is locked');
  });
});
