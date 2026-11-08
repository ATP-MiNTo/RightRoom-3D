import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createDefaultCalibration } from '@rp/schema';
import { RoomPlannerDb, setDbForTests } from '../persistence/db';
import { useMaterials } from '../store/materialStore';
import { useUiStore } from '../store/uiStore';

vi.mock('../materials/uploadPhoto', () => ({ uploadPhoto: vi.fn() }));
import { uploadPhoto } from '../materials/uploadPhoto';
import MaterialsDialog from './MaterialsDialog';

let db: RoomPlannerDb;
let n = 0;

beforeEach(() => {
  db = new RoomPlannerDb(`materials-photo-${n++}`);
  setDbForTests(db);
  useMaterials.setState({ items: {}, loaded: true });
  useUiStore.setState({ calibration: null });
  vi.mocked(uploadPhoto).mockReset();
});
afterEach(async () => {
  cleanup();
  setDbForTests(null);
  db.close();
  await db.delete();
});

const photo = new File(['x'], 'oak.png', { type: 'image/png' });

describe('uploading a photo', () => {
  it('accepts the supported types and opens the calibration popup for the stored photo', async () => {
    vi.mocked(uploadPhoto).mockResolvedValue({ ok: true, originalAssetId: 'hash1', name: 'oak' });
    render(<MaterialsDialog onClose={() => undefined} />);
    const input = screen.getByTestId<HTMLInputElement>('photo-upload');
    expect(input.accept).toContain('image/jpeg');
    expect(input.accept).toContain('image/png');
    expect(input.accept).toContain('image/webp');
    expect(input.accept).toContain('.heic');
    fireEvent.change(input, { target: { files: [photo] } });
    await waitFor(() =>
      expect(useUiStore.getState().calibration).toEqual({ originalAssetId: 'hash1', name: 'oak' }),
    );
    expect(uploadPhoto).toHaveBeenCalledWith(photo);
    expect(screen.queryByTestId('upload-error')).toBeNull();
  });

  it('shows a friendly error for a file that cannot be used and opens nothing', async () => {
    vi.mocked(uploadPhoto).mockResolvedValue({
      ok: false,
      error: '“a.txt” is not a supported photo.',
    });
    render(<MaterialsDialog onClose={() => undefined} />);
    fireEvent.change(screen.getByTestId('photo-upload'), {
      target: { files: [new File(['x'], 'a.txt')] },
    });
    expect(await screen.findByTestId('upload-error')).toHaveTextContent('not a supported photo');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(useUiStore.getState().calibration).toBeNull();
    expect(screen.getByTestId('photo-upload')).not.toBeDisabled();
  });

  it('takes a photo dropped on the dialog', async () => {
    vi.mocked(uploadPhoto).mockResolvedValue({ ok: true, originalAssetId: 'h2', name: 'oak' });
    render(<MaterialsDialog onClose={() => undefined} />);
    const dialog = screen.getByTestId('materials-dialog');
    fireEvent.dragOver(dialog, { dataTransfer: { types: ['Files'], files: [photo] } });
    expect(dialog).toHaveAttribute('data-dragging');
    fireEvent.drop(dialog, { dataTransfer: { types: ['Files'], files: [photo] } });
    await waitFor(() => expect(useUiStore.getState().calibration?.originalAssetId).toBe('h2'));
    expect(dialog).not.toHaveAttribute('data-dragging');
  });

  it('ignores a drag that carries no files', () => {
    render(<MaterialsDialog onClose={() => undefined} />);
    const dialog = screen.getByTestId('materials-dialog');
    fireEvent.dragOver(dialog, { dataTransfer: { types: ['text/plain'] } });
    expect(dialog).not.toHaveAttribute('data-dragging');
  });

  it('opens the first of several photos and says so', async () => {
    vi.mocked(uploadPhoto).mockResolvedValue({ ok: true, originalAssetId: 'h3', name: 'a' });
    render(<MaterialsDialog onClose={() => undefined} />);
    fireEvent.change(screen.getByTestId('photo-upload'), { target: { files: [photo, photo] } });
    expect(await screen.findByTestId('upload-error')).toHaveTextContent('first photo');
    expect(uploadPhoto).toHaveBeenCalledTimes(1);
    expect(useUiStore.getState().calibration?.originalAssetId).toBe('h3');
  });
});

describe('photo materials in the list', () => {
  const material = {
    id: 'm1',
    name: 'Oak',
    roughness: 0.5,
    source: {
      kind: 'photo' as const,
      originalAssetId: 'orig-hash',
      albedoAssetId: 'albedo-hash',
      realSize: { w: 600, h: 600 },
      tiling: 'repeat' as const,
      calibration: createDefaultCalibration(),
    },
  };

  it('offers Calibrate again, which reopens the popup from the stored original', () => {
    useMaterials.getState().set([material]);
    render(<MaterialsDialog onClose={() => undefined} />);
    expect(screen.getByText('Photo')).toBeInTheDocument();
    expect(screen.queryByLabelText('Colour hex')).toBeNull();
    fireEvent.click(screen.getByTestId('material-calibrate-m1'));
    expect(useUiStore.getState().calibration).toEqual({
      originalAssetId: 'orig-hash',
      materialId: 'm1',
    });
  });

  it('draws the swatch as the fallback grey until a thumbnail exists', () => {
    useMaterials.getState().set([material]);
    render(<MaterialsDialog onClose={() => undefined} />);
    expect(screen.getByTestId('material-swatch-m1').style.background).toBe('rgb(204, 204, 204)');
  });

  it('has no Calibrate again on a colour fill', () => {
    useMaterials
      .getState()
      .set([
        { id: 'c1', name: 'Paint', roughness: 0.5, source: { kind: 'color', hex: '#112233' } },
      ]);
    render(<MaterialsDialog onClose={() => undefined} />);
    expect(screen.queryByTestId('material-calibrate-c1')).toBeNull();
  });
});
