import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createDefaultCalibration, type CalibrationSettings, type Material } from '@rp/schema';
import { putAssets } from '../persistence/assets';
import { RoomPlannerDb, setDbForTests } from '../persistence/db';
import { listMaterials } from '../persistence/materials';
import { useMaterials } from '../store/materialStore';

const engine = vi.hoisted(() => ({
  load: vi.fn<(bytes: ArrayBuffer) => Promise<{ width: number; height: number }>>(),
  preview:
    vi.fn<(settings: CalibrationSettings, size: { w: number; h: number }) => Promise<unknown>>(),
  bake: vi.fn<
    (
      settings: CalibrationSettings,
      size: { w: number; h: number },
    ) => Promise<{ albedo: Blob; normal: Blob | null }>
  >(),
  dispose: vi.fn<() => void>(),
}));
vi.mock('./calibrationClient', () => ({ createCalibrationEngine: () => engine }));
vi.mock('./photoCanvas', () => ({ decodeToCanvas: vi.fn() }));
vi.mock('./SamplePreview', () => ({
  SamplePreview: (p: { frame: unknown; size: { w: number; h: number } | null; tiling: string }) => (
    <div
      data-testid="sample"
      data-has-frame={p.frame ? 'yes' : 'no'}
      data-size={JSON.stringify(p.size)}
      data-tiling={p.tiling}
    />
  ),
}));
import { decodeToCanvas } from './photoCanvas';
import CalibrationDialog from './CalibrationDialog';

let db: RoomPlannerDb;
let n = 0;
let originalId: string;
const frame = { width: 2, height: 2, buffer: new ArrayBuffer(16) };

function photoCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 200;
  c.height = 100;
  return c;
}

beforeEach(async () => {
  db = new RoomPlannerDb(`calibration-dialog-${n++}`);
  setDbForTests(db);
  useMaterials.setState({ items: {}, loaded: true });
  originalId = (
    await putAssets(db, [{ data: new Uint8Array([n, 1, 2]).buffer, mime: 'image/png' }])
  )[0]!;
  engine.load.mockReset().mockResolvedValue({ width: 200, height: 100 });
  engine.preview.mockReset().mockResolvedValue(frame);
  engine.dispose.mockReset();
  engine.bake.mockReset().mockResolvedValue({
    albedo: new Blob(['albedo-bytes'], { type: 'image/webp' }),
    normal: new Blob(['normal-bytes'], { type: 'image/webp' }),
  });
  vi.mocked(decodeToCanvas)
    .mockReset()
    .mockImplementation(async () => photoCanvas());
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () =>
      ({
        drawImage: vi.fn(),
        getImageData: (_x: number, _y: number, w: number, h: number) => {
          const data = new Uint8ClampedArray(w * h * 4);
          for (let i = 0; i < w * h; i++) data.set([250, 220, 140, 255], i * 4);
          return { width: w, height: h, data };
        },
      }) as unknown as CanvasRenderingContext2D,
  );
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  setDbForTests(null);
  db.close();
  await db.delete();
});

const open = async (props: Partial<React.ComponentProps<typeof CalibrationDialog>> = {}) => {
  const onClose = vi.fn();
  render(<CalibrationDialog originalAssetId={originalId} onClose={onClose} {...props} />);
  await screen.findByTestId('photo-view');
  return onClose;
};
const lastPreview = () => engine.preview.mock.calls.at(-1)!;
const frameRect = () => {
  const view = screen.getByTestId('photo-view');
  view.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
  return view;
};

describe('the calibration popup', () => {
  it('is a labelled dialog that opens the photo and offers every control of the PRD table', async () => {
    render(<CalibrationDialog originalAssetId={originalId} onClose={() => undefined} />);
    expect(screen.getByRole('dialog', { name: 'Calibrate material' })).toBeInTheDocument();
    expect(screen.getByTestId('cal-loading')).toBeInTheDocument();
    await screen.findByTestId('photo-view');
    for (const legend of [
      'Perspective',
      'Scale / size',
      'Neutral light',
      'Even out (optional)',
      'Hue / saturation',
      'Seamless',
      'Relief',
      'Roughness',
      'Tiling',
    ])
      expect(screen.getByText(legend, { selector: 'legend' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /corner$/ })).toHaveLength(4);
    expect(screen.getByTestId('cal-tip')).toHaveTextContent('even, indirect light');
    for (const id of ['cal-save', 'cal-cancel', 'cal-reset'])
      expect(screen.getByTestId(id)).toBeInTheDocument();
    expect(screen.getByTestId('even-out')).toHaveValue('0');
    expect(screen.getByTestId('size-w')).toHaveValue('60');
    expect(screen.getByTestId('size-h')).toHaveValue('60');
    expect(screen.getByTestId('cal-name')).toHaveValue('New material');
    expect(engine.load).toHaveBeenCalledWith(expect.any(ArrayBuffer));
  });

  it('starts a new material from the suggested name', async () => {
    await open({ name: 'Oak planks' });
    expect(screen.getByTestId('cal-name')).toHaveValue('Oak planks');
  });

  it('says so when the photo cannot be opened', async () => {
    vi.mocked(decodeToCanvas).mockRejectedValue(new Error('bad'));
    render(<CalibrationDialog originalAssetId={originalId} onClose={() => undefined} />);
    expect(await screen.findByTestId('cal-load-error')).toHaveTextContent('could not be opened');
    expect(screen.getByTestId('cal-save')).toBeDisabled();
  });

  it('says so when the stored photo is missing', async () => {
    render(<CalibrationDialog originalAssetId={'0'.repeat(64)} onClose={() => undefined} />);
    expect(await screen.findByTestId('cal-load-error')).toBeInTheDocument();
  });

  it('runs a debounced live preview and passes it to the sample surface', async () => {
    await open();
    await waitFor(() =>
      expect(screen.getByTestId('sample')).toHaveAttribute('data-has-frame', 'yes'),
    );
    const [settings, size] = lastPreview();
    expect(size).toEqual({ w: 600, h: 600 });
    expect(settings.evenOut).toBe(0);
    engine.preview.mockClear();
    fireEvent.change(screen.getByTestId('hue'), { target: { value: '40' } });
    fireEvent.change(screen.getByTestId('hue'), { target: { value: '50' } });
    await waitFor(() => expect(engine.preview).toHaveBeenCalledTimes(1));
    expect(lastPreview()[0].hue).toBe(50);
  });

  it('does not preview again for a name edit', async () => {
    await open();
    await waitFor(() => expect(engine.preview).toHaveBeenCalled());
    engine.preview.mockClear();
    fireEvent.change(screen.getByTestId('cal-name'), { target: { value: 'Oak' } });
    await new Promise((r) => setTimeout(r, 150));
    expect(engine.preview).not.toHaveBeenCalled();
  });

  it('takes the size typed in cm and rejects one that is not a length', async () => {
    await open();
    fireEvent.change(screen.getByTestId('size-w'), { target: { value: '90' } });
    fireEvent.change(screen.getByTestId('size-h'), { target: { value: '45.5' } });
    await waitFor(() => expect(lastPreview()[1]).toEqual({ w: 900, h: 455 }));
    engine.preview.mockClear();
    fireEvent.change(screen.getByTestId('size-w'), { target: { value: 'wide' } });
    expect(screen.getByTestId('size-error')).toBeInTheDocument();
    expect(screen.getByTestId('size-w')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('cal-save')).toBeDisabled();
    fireEvent.change(screen.getByTestId('size-w'), { target: { value: '0' } });
    expect(screen.getByTestId('cal-save')).toBeDisabled();
    await new Promise((r) => setTimeout(r, 120));
    expect(engine.preview).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('size-w'), { target: { value: '1.2m' } });
    expect(screen.queryByTestId('size-error')).toBeNull();
  });

  it('moves a corner with the arrow keys, and further with Shift', async () => {
    await open();
    const corner = screen.getByTestId('corner-1');
    expect(corner.style.left).toBe('100%');
    corner.focus();
    fireEvent.keyDown(corner, { key: 'ArrowLeft' });
    expect(corner.style.left).toBe('99.8%');
    fireEvent.keyDown(corner, { key: 'ArrowDown', shiftKey: true });
    expect(corner.style.top).toBe('2%');
    fireEvent.keyDown(corner, { key: 'ArrowRight', shiftKey: true });
    fireEvent.keyDown(corner, { key: 'ArrowRight', shiftKey: true });
    expect(corner.style.left).toBe('100%');
    fireEvent.keyDown(corner, { key: 'Enter' });
    await waitFor(() => expect(lastPreview()[0].perspective.corners[1]).toEqual({ x: 1, y: 0.02 }));
  });

  it('drags a corner with the pointer, and returns to the whole photo', async () => {
    await open();
    frameRect();
    const corner = screen.getByTestId('corner-2');
    fireEvent.pointerDown(corner, { pointerId: 1, clientX: 200, clientY: 100 });
    fireEvent.pointerMove(corner, { pointerId: 1, clientX: 150, clientY: 80 });
    expect(corner.style.left).toBe('75%');
    expect(corner.style.top).toBe('80%');
    fireEvent.pointerUp(corner, { pointerId: 1 });
    fireEvent.pointerMove(corner, { pointerId: 1, clientX: 10, clientY: 10 });
    expect(corner.style.left).toBe('75%');
    fireEvent.click(screen.getByTestId('reset-corners'));
    expect(corner.style.left).toBe('100%');
  });

  it('sets the size from a line drawn over a known length', async () => {
    await open();
    fireEvent.click(screen.getByTestId('mode-line'));
    const view = frameRect();
    fireEvent.pointerDown(view, { pointerId: 1, clientX: 20, clientY: 50 });
    fireEvent.pointerMove(view, { pointerId: 1, clientX: 120, clientY: 50 });
    fireEvent.pointerUp(view, { pointerId: 1 });
    // half the photo's width: the photo is 2:1, so the flattened area is 2 units wide and the line 1
    fireEvent.change(screen.getByTestId('line-length'), { target: { value: '30' } });
    expect(screen.getByTestId('size-w')).toHaveValue('60');
    expect(screen.getByTestId('size-h')).toHaveValue('30');
    expect(screen.getByTestId('size-w')).toHaveAttribute('readonly');
    await waitFor(() => expect(lastPreview()[1]).toEqual({ w: 600, h: 300 }));
    fireEvent.click(screen.getByTestId('remove-line'));
    expect(screen.queryByTestId('line-length')).toBeNull();
    expect(screen.getByTestId('size-w')).not.toHaveAttribute('readonly');
    // a stray move without a button down draws nothing
    fireEvent.pointerMove(view, { pointerId: 1, clientX: 5, clientY: 5 });
  });

  it('follows a changed corner while a line gives the size', async () => {
    await open();
    fireEvent.click(screen.getByTestId('mode-line'));
    const view = frameRect();
    fireEvent.pointerDown(view, { pointerId: 1, clientX: 0, clientY: 50 });
    fireEvent.pointerMove(view, { pointerId: 1, clientX: 100, clientY: 50 });
    fireEvent.pointerUp(view, { pointerId: 1 });
    fireEvent.change(screen.getByTestId('line-length'), { target: { value: '30' } });
    expect(screen.getByTestId('size-w')).toHaveValue('60');
    fireEvent.click(screen.getByTestId('mode-line'));
    fireEvent.keyDown(screen.getByTestId('corner-1'), { key: 'ArrowLeft', shiftKey: true });
    expect(screen.getByTestId('size-w')).not.toHaveValue('60');
  });

  it('keeps a typed line length that is not a length from changing the size', async () => {
    await open();
    fireEvent.click(screen.getByTestId('mode-line'));
    const view = frameRect();
    fireEvent.pointerDown(view, { pointerId: 1, clientX: 0, clientY: 50 });
    fireEvent.pointerUp(view, { pointerId: 1 });
    fireEvent.change(screen.getByTestId('line-length'), { target: { value: 'abc' } });
    expect(screen.getByTestId('line-length')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('size-w')).toHaveValue('60');
  });

  it('picks a neutral reference with the eyedropper and removes the cast', async () => {
    await open();
    expect(screen.getByTestId('pick-status')).toHaveTextContent('No area picked');
    fireEvent.click(screen.getByTestId('mode-pick'));
    const view = frameRect();
    fireEvent.click(view, { clientX: 100, clientY: 50 });
    expect(screen.getByTestId('pick-status')).toHaveTextContent('removed');
    expect(screen.getByTestId('picked-point')).toBeInTheDocument();
    await waitFor(() => expect(lastPreview()[0].neutralLight.picked).toEqual({ x: 0.5, y: 0.5 }));
    const { gain } = lastPreview()[0].neutralLight;
    // the picked area is yellow, so blue is lifted and red is lowered
    expect(gain.b).toBeGreaterThan(1);
    expect(gain.r).toBeLessThan(1);
    // back on the corner mode after a pick; the eyedropper is not left armed
    expect(screen.getByTestId('mode-pick')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByTestId('clear-pick'));
    expect(screen.queryByTestId('picked-point')).toBeNull();
    await waitFor(() => expect(lastPreview()[0].neutralLight.gain).toEqual({ r: 1, g: 1, b: 1 }));
  });

  it('ignores a click on the photo outside the eyedropper mode', async () => {
    await open();
    fireEvent.click(frameRect(), { clientX: 100, clientY: 50 });
    expect(screen.getByTestId('pick-status')).toHaveTextContent('No area picked');
  });

  it('toggles a mode off by pressing its button again', async () => {
    await open();
    fireEvent.click(screen.getByTestId('mode-pick'));
    expect(screen.getByTestId('mode-pick')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('corner-0')).toBeDisabled();
    fireEvent.click(screen.getByTestId('mode-pick'));
    expect(screen.getByTestId('corner-0')).not.toBeDisabled();
  });

  it('sends exposure, even out, seamless, relief and tiling to the preview', async () => {
    await open();
    fireEvent.change(screen.getByTestId('exposure'), { target: { value: '1.5' } });
    fireEvent.change(screen.getByTestId('even-out'), { target: { value: '0.5' } });
    fireEvent.change(screen.getByTestId('saturation'), { target: { value: '-0.5' } });
    expect(screen.getByTestId('blend-width')).toBeDisabled();
    fireEvent.click(screen.getByTestId('seamless'));
    expect(screen.getByTestId('blend-width')).not.toBeDisabled();
    fireEvent.change(screen.getByTestId('blend-width'), { target: { value: '0.2' } });
    fireEvent.change(screen.getByTestId('relief'), { target: { value: '0.8' } });
    fireEvent.change(screen.getByTestId('tiling'), { target: { value: 'mirror' } });
    await waitFor(() => expect(lastPreview()[0].relief).toBe(0.8));
    const s = lastPreview()[0];
    expect(s.neutralLight.exposure).toBe(1.5);
    expect(s.evenOut).toBe(0.5);
    expect(s.saturation).toBe(-0.5);
    expect(s.seamless).toEqual({ on: true, blendWidth: 0.2 });
    expect(screen.getByTestId('sample')).toHaveAttribute('data-tiling', 'mirror');
  });

  it('saves a new photo material: bakes once, stores both textures and the settings', async () => {
    const onClose = await open();
    fireEvent.change(screen.getByTestId('cal-name'), { target: { value: '  Oak tile ' } });
    fireEvent.change(screen.getByTestId('size-w'), { target: { value: '45' } });
    fireEvent.change(screen.getByTestId('size-h'), { target: { value: '30' } });
    fireEvent.change(screen.getByTestId('tiling'), { target: { value: 'mirror' } });
    fireEvent.change(screen.getByTestId('roughness'), { target: { value: '0.25' } });
    fireEvent.click(screen.getByTestId('cal-save'));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(engine.bake).toHaveBeenCalledTimes(1);
    expect(engine.bake.mock.calls[0]![1]).toEqual({ w: 450, h: 300 });
    const [m] = await listMaterials(db);
    expect(m).toMatchObject({ name: 'Oak tile', roughness: 0.75 });
    expect(m!.source).toMatchObject({
      kind: 'photo',
      originalAssetId: originalId,
      realSize: { w: 450, h: 300 },
      tiling: 'mirror',
    });
    const source = m!.source as Extract<Material['source'], { kind: 'photo' }>;
    expect(source.calibration.relief).toBe(0.5);
    expect(source.normalAssetId).toBeTruthy();
    expect(await db.assets.get(source.albedoAssetId)).toMatchObject({ mime: 'image/webp' });
    expect(await db.assets.get(source.normalAssetId!)).toBeTruthy();
    expect(useMaterials.getState().items[m!.id]).toEqual(m);
  });

  it('saves without a normal map when relief is off, and keeps a usable line in the settings', async () => {
    engine.bake.mockResolvedValue({ albedo: new Blob(['only-albedo']), normal: null });
    const onClose = await open();
    fireEvent.change(screen.getByTestId('relief'), { target: { value: '0' } });
    fireEvent.click(screen.getByTestId('mode-line'));
    const view = frameRect();
    fireEvent.pointerDown(view, { pointerId: 1, clientX: 0, clientY: 50 });
    fireEvent.pointerMove(view, { pointerId: 1, clientX: 100, clientY: 50 });
    fireEvent.pointerUp(view, { pointerId: 1 });
    fireEvent.change(screen.getByTestId('line-length'), { target: { value: '30' } });
    fireEvent.click(screen.getByTestId('cal-save'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [m] = await listMaterials(db);
    const source = m!.source as Extract<Material['source'], { kind: 'photo' }>;
    expect(source.normalAssetId).toBeUndefined();
    expect(source.calibration.scale.line).toMatchObject({ length: 300 });
    expect(source.realSize).toEqual({ w: 600, h: 300 });
    expect(await db.assets.count()).toBe(2); // the original and the albedo
  });

  it('drops a drawn line that never got a length', async () => {
    const onClose = await open();
    fireEvent.click(screen.getByTestId('mode-line'));
    const view = frameRect();
    fireEvent.pointerDown(view, { pointerId: 1, clientX: 0, clientY: 50 });
    fireEvent.pointerUp(view, { pointerId: 1 });
    fireEvent.click(screen.getByTestId('cal-save'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [m] = await listMaterials(db);
    expect((m!.source as Extract<Material['source'], { kind: 'photo' }>).calibration.scale).toEqual(
      {},
    );
  });

  it('calibrates an existing material again from its stored settings and keeps its id', async () => {
    const calibration = { ...createDefaultCalibration(), hue: 30, relief: 0.2 };
    const existing: Material = {
      id: 'm1',
      name: 'Oak',
      roughness: 0.3,
      source: {
        kind: 'photo',
        originalAssetId: originalId,
        albedoAssetId: 'old-albedo',
        realSize: { w: 900, h: 450 },
        tiling: 'mirror',
        calibration,
      },
    };
    await db.materials.put(existing);
    useMaterials.getState().set([existing]);
    const onClose = await open({ materialId: 'm1' });
    expect(screen.getByTestId('cal-name')).toHaveValue('Oak');
    expect(screen.getByTestId('size-w')).toHaveValue('90');
    expect(screen.getByTestId('size-h')).toHaveValue('45');
    expect(screen.getByTestId('tiling')).toHaveValue('mirror');
    expect(screen.getByTestId('hue')).toHaveValue('30');
    expect(screen.getByTestId('roughness')).toHaveValue('0.7');
    fireEvent.change(screen.getByTestId('hue'), { target: { value: '-20' } });
    fireEvent.click(screen.getByTestId('cal-save'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const stored = await listMaterials(db);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ id: 'm1', name: 'Oak', roughness: 0.3 });
    const source = stored[0]!.source as Extract<Material['source'], { kind: 'photo' }>;
    expect(source.albedoAssetId).not.toBe('old-albedo');
    expect(source.originalAssetId).toBe(originalId);
    expect(source.tiling).toBe('mirror');
    expect(source.realSize).toEqual({ w: 900, h: 450 });
    expect(source.calibration.hue).toBe(-20);
  });

  it('keeps the line tools off until the photo is decoded, then follows the saved line', async () => {
    const calibration = createDefaultCalibration();
    calibration.scale = { line: { a: { x: 0, y: 0.5 }, b: { x: 0.5, y: 0.5 }, length: 300 } };
    const existing: Material = {
      id: 'm2',
      name: 'Slate',
      roughness: 0.5,
      source: {
        kind: 'photo',
        originalAssetId: originalId,
        albedoAssetId: 'a',
        realSize: { w: 900, h: 450 },
        tiling: 'repeat',
        calibration,
      },
    };
    useMaterials.getState().set([existing]);
    let release!: () => void;
    vi.mocked(decodeToCanvas).mockImplementation(
      () => new Promise((resolve) => (release = () => resolve(photoCanvas()))),
    );
    render(
      <CalibrationDialog originalAssetId={originalId} materialId="m2" onClose={() => undefined} />,
    );
    expect(await screen.findByTestId('cal-loading')).toBeInTheDocument();
    expect(screen.getByTestId('line-length')).toBeDisabled();
    expect(screen.getByTestId('mode-line')).toBeDisabled();
    expect(screen.getByTestId('size-w')).not.toHaveAttribute('readonly');
    await waitFor(() => expect(release).toBeTypeOf('function'));
    release();
    await screen.findByTestId('photo-view');
    expect(screen.getByTestId('line-length')).toBeEnabled();
    expect(screen.getByTestId('mode-line')).toBeEnabled();
    // half of the 2:1 photo's width is 30 cm, so the flattened 2 x 1 area is 60 x 30 cm
    expect(screen.getByTestId('size-w')).toHaveValue('60');
    expect(screen.getByTestId('size-h')).toHaveValue('30');
  });

  it('Reset restores the opening values and Cancel stores nothing', async () => {
    const onClose = await open();
    fireEvent.change(screen.getByTestId('cal-name'), { target: { value: 'Changed' } });
    fireEvent.change(screen.getByTestId('hue'), { target: { value: '90' } });
    fireEvent.change(screen.getByTestId('size-w'), { target: { value: '12' } });
    fireEvent.click(screen.getByTestId('cal-reset'));
    expect(screen.getByTestId('cal-name')).toHaveValue('New material');
    expect(screen.getByTestId('hue')).toHaveValue('0');
    expect(screen.getByTestId('size-w')).toHaveValue('60');
    fireEvent.click(screen.getByTestId('cal-cancel'));
    expect(onClose).toHaveBeenCalledOnce();
    expect(await listMaterials(db)).toEqual([]);
    expect(engine.bake).not.toHaveBeenCalled();
  });

  it('closes on Escape and disposes the worker when it goes away', async () => {
    const onClose = await open();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
    cleanup();
    expect(engine.dispose).toHaveBeenCalled();
  });

  it('needs a name to save', async () => {
    await open();
    fireEvent.change(screen.getByTestId('cal-name'), { target: { value: '   ' } });
    expect(screen.getByTestId('cal-save')).toBeDisabled();
  });

  it('reports a failed bake and stays open', async () => {
    engine.bake.mockRejectedValue(new Error('out of memory'));
    const onClose = await open();
    fireEvent.click(screen.getByTestId('cal-save'));
    expect(await screen.findByTestId('cal-save-error')).toHaveTextContent('Calibration failed');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId('cal-save')).not.toBeDisabled();
  });

  it('reports textures that could not be stored', async () => {
    const onClose = await open();
    vi.spyOn(db.assets, 'bulkGet').mockRejectedValue(new Error('quota'));
    fireEvent.click(screen.getByTestId('cal-save'));
    expect(await screen.findByTestId('cal-save-error')).toHaveTextContent('could not be stored');
    expect(onClose).not.toHaveBeenCalled();
    expect(await listMaterials(db)).toEqual([]);
  });

  it('reports a material that could not be saved', async () => {
    const onClose = await open();
    vi.spyOn(db.materials, 'put').mockRejectedValue(new Error('disk'));
    fireEvent.click(screen.getByTestId('cal-save'));
    expect(await screen.findByTestId('cal-save-error')).toHaveTextContent('could not be saved');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows the sections inside one dialog', async () => {
    await open();
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByRole('group').length).toBeGreaterThanOrEqual(9);
  });
});
