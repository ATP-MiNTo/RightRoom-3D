import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RoomPlannerDb, setDbForTests } from '../persistence/db';
import { listMaterials } from '../persistence/materials';
import { useMaterials } from '../store/materialStore';
import MaterialsDialog from './MaterialsDialog';

let db: RoomPlannerDb;
let n = 0;

beforeEach(() => {
  db = new RoomPlannerDb(`materials-dialog-${n++}`);
  setDbForTests(db);
  useMaterials.setState({ items: {}, loaded: true });
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  setDbForTests(null);
  db.close();
  await db.delete();
});

async function add(name: string, hex?: string) {
  fireEvent.change(screen.getByTestId('new-material-name'), { target: { value: name } });
  if (hex) fireEvent.change(screen.getByTestId('new-material-hex'), { target: { value: hex } });
  fireEvent.click(screen.getByTestId('add-material'));
  await screen.findByTestId('material-row');
  await waitFor(() => expect(screen.getByTestId('new-material-name')).toHaveValue(''));
}

describe('MaterialsDialog', () => {
  it('is a labelled dialog with an empty state', () => {
    render(<MaterialsDialog onClose={() => undefined} />);
    expect(screen.getByRole('dialog', { name: 'Materials' })).toBeInTheDocument();
    expect(screen.getByText('No materials yet.')).toBeInTheDocument();
    expect(screen.getByTestId('add-material')).toBeDisabled();
  });

  it('adds a colour fill and stores it', async () => {
    render(<MaterialsDialog onClose={() => undefined} />);
    await add('Sage', '#8a9a5b');
    expect(screen.queryByText('No materials yet.')).toBeNull();
    const [m] = await listMaterials(db);
    expect(m).toMatchObject({ name: 'Sage', source: { kind: 'color', hex: '#8a9a5b' } });
    expect(screen.getByTestId(`material-swatch-${m!.id}`).style.background).toBe(
      'rgb(138, 154, 91)',
    );
  });

  it('keeps Add disabled for an invalid hex', () => {
    render(<MaterialsDialog onClose={() => undefined} />);
    fireEvent.change(screen.getByTestId('new-material-name'), { target: { value: 'x' } });
    fireEvent.change(screen.getByTestId('new-material-hex'), { target: { value: '#12' } });
    expect(screen.getByTestId('add-material')).toBeDisabled();
  });

  it('renames on blur', async () => {
    render(<MaterialsDialog onClose={() => undefined} />);
    await add('Old');
    const input = screen.getByDisplayValue('Old');
    fireEvent.change(input, { target: { value: 'Newer' } });
    fireEvent.blur(input);
    await waitFor(async () => expect((await listMaterials(db))[0]!.name).toBe('Newer'));
  });

  it('saves a roughness and a colour change once the edits settle', async () => {
    render(<MaterialsDialog onClose={() => undefined} />);
    await add('Paint', '#000000');
    const row = within(screen.getByTestId('material-row'));
    fireEvent.change(row.getByLabelText('Roughness'), { target: { value: '0.8' } });
    fireEvent.change(row.getByLabelText('Colour hex'), { target: { value: '#ff8800' } });
    await waitFor(async () => {
      const m = (await listMaterials(db))[0]!;
      expect(m.roughness).toBeCloseTo(0.2);
      expect(m.source).toEqual({ kind: 'color', hex: '#ff8800' });
    });
  });

  it('deletes after confirming and not when declined', async () => {
    render(<MaterialsDialog onClose={() => undefined} />);
    await add('Doomed');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    const [button] = screen.getAllByText('Delete');
    fireEvent.click(button!);
    expect(await listMaterials(db)).toHaveLength(1);
    confirm.mockReturnValueOnce(true);
    fireEvent.click(button!);
    await screen.findByText('No materials yet.');
    expect(await listMaterials(db)).toHaveLength(0);
  });

  it('lists materials by name and calls onClose', () => {
    useMaterials.getState().set([
      { id: 'b', name: 'Beta', roughness: 0.5, source: { kind: 'color', hex: '#222222' } },
      { id: 'a', name: 'Alpha', roughness: 0.5, source: { kind: 'color', hex: '#111111' } },
    ]);
    const onClose = vi.fn();
    render(<MaterialsDialog onClose={onClose} />);
    const names = screen
      .getAllByLabelText('Material name')
      .map((i) => (i as HTMLInputElement).value);
    expect(names).toEqual(['Alpha', 'Beta']);
    fireEvent.click(screen.getByText('Close'));
    expect(onClose).toHaveBeenCalled();
  });
});
