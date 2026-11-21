import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { drawWall } from '../store/actions';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { CaptureError, viewCapture } from '../viewport3d/captureRegistry';
import ExportDialog from './ExportDialog';
import { ExportMenu } from './ExportMenu';

const download = vi.hoisted(() => vi.fn<(name: string, bytes: Uint8Array, type: string) => void>());
vi.mock('./projectFile', () => ({ downloadFile: download }));

// jsdom cannot draw an SVG into a canvas, so the raster step hands back fixed bytes
vi.mock('../export/rasterize', () => ({
  withRaster: async (_svg: string, width: number, height: number, draw: (r: unknown) => unknown) =>
    draw({
      canvas: {},
      ctx: { getImageData: () => ({ data: new Uint8ClampedArray(width * height * 4) }) },
    }),
  canvasBlob: async () => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])]),
}));

const latin1 = (b: Uint8Array) => Array.from(b.slice(0, 8), (c) => String.fromCharCode(c)).join('');

function drawRoom() {
  drawWall({ x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
  drawWall({ x: 4000, y: 0 }, { x: 4000, y: 3000 }, 100);
  drawWall({ x: 4000, y: 3000 }, { x: 0, y: 3000 }, 100);
  drawWall({ x: 0, y: 3000 }, { x: 0, y: 0 }, 100);
}

beforeEach(() => {
  download.mockClear();
  useProjectStore.getState().loadProject(createEmptyProject('Den'));
  useUiStore.getState().setMessage('');
});
afterEach(() => {
  viewCapture.capture = null;
});

describe('Export menu', () => {
  it('opens the dialog for the plan or the view and closes it', async () => {
    render(<ExportMenu />);
    fireEvent.click(screen.getByTestId('export-menu'));
    fireEvent.click(screen.getByTestId('export-plan'));
    const dialog = await screen.findByTestId('export-dialog');
    expect(dialog).toHaveAccessibleName('Export plan');
    fireEvent.click(within(dialog).getByTestId('export-close'));
    expect(screen.queryByTestId('export-dialog')).toBeNull();
    fireEvent.click(screen.getByTestId('export-menu'));
    fireEvent.click(screen.getByTestId('export-view'));
    expect(await screen.findByTestId('export-dialog')).toHaveAccessibleName('Export view');
    fireEvent.keyDown(screen.getByTestId('shot-size'), { key: 'Escape' });
    expect(screen.queryByTestId('export-dialog')).toBeNull();
  });
});

describe('Export plan dialog', () => {
  it('says there is nothing to export in an empty project', async () => {
    render(<ExportDialog kind="plan" onClose={() => undefined} />);
    fireEvent.click(screen.getByTestId('export-run'));
    expect(await screen.findByTestId('message')).toHaveTextContent('nothing to export');
    expect(download).not.toHaveBeenCalled();
  });

  it('downloads <name>-plan.png with the chosen options', async () => {
    drawRoom();
    render(<ExportDialog kind="plan" onClose={() => undefined} />);
    expect(screen.getByTestId('export-scale')).toHaveValue('50');
    expect(screen.getByTestId('export-dpi')).toHaveValue('150');
    fireEvent.click(screen.getByTestId('export-run'));
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    const [name, bytes, type] = download.mock.calls[0]!;
    expect(name).toBe('Den-plan.png');
    expect(type).toBe('image/png');
    expect(bytes[1]).toBe(0x50);
    expect(screen.getByTestId('message')).toHaveTextContent('Exported the plan as Den-plan.png.');
  });

  it('downloads a PDF on A3 and says when the scale fell back to fit', async () => {
    drawWall({ x: 0, y: 0 }, { x: 40_000, y: 0 }, 100);
    render(<ExportDialog kind="plan" onClose={() => undefined} />);
    fireEvent.change(screen.getByTestId('export-format'), { target: { value: 'pdf' } });
    fireEvent.change(screen.getByTestId('export-paper'), { target: { value: 'A3' } });
    fireEvent.change(screen.getByTestId('export-scale'), { target: { value: '20' } });
    expect(screen.getByTestId('export-run')).toHaveTextContent('Export PDF');
    fireEvent.click(screen.getByTestId('export-run'));
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    const [name, bytes, type] = download.mock.calls[0]!;
    expect(name).toBe('Den-plan.pdf');
    expect(type).toBe('application/pdf');
    expect(latin1(bytes)).toBe('%PDF-1.4');
    expect(screen.getByTestId('message')).toHaveTextContent('does not fit A3 at 1:20');
  });
});

describe('Export view dialog', () => {
  it('asks for the 3D view when none is mounted', async () => {
    render(<ExportDialog kind="view" onClose={() => undefined} />);
    fireEvent.click(screen.getByTestId('export-run'));
    expect(await screen.findByTestId('message')).toHaveTextContent('Show the 3D view');
  });

  it('captures 1920 x 1080 by default and saves <name>-view.png', async () => {
    const capture = vi.fn(async () => new Blob([new Uint8Array([1, 2, 3])]));
    viewCapture.capture = capture;
    render(<ExportDialog kind="view" onClose={() => undefined} />);
    fireEvent.click(screen.getByTestId('export-run'));
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    expect(capture).toHaveBeenCalledWith(1920, 1080);
    expect(download.mock.calls[0]![0]).toBe('Den-view.png');
    fireEvent.change(screen.getByTestId('shot-size'), { target: { value: 'uhd' } });
    fireEvent.click(screen.getByTestId('export-run'));
    await waitFor(() => expect(capture).toHaveBeenCalledWith(3840, 2160));
  });

  it('checks a custom size before it renders', () => {
    viewCapture.capture = vi.fn();
    render(<ExportDialog kind="view" onClose={() => undefined} />);
    fireEvent.change(screen.getByTestId('shot-size'), { target: { value: 'custom' } });
    fireEvent.change(screen.getByTestId('shot-width'), { target: { value: '20000' } });
    expect(screen.getByTestId('shot-size-error')).toHaveTextContent('at most');
    expect(screen.getByTestId('export-run')).toBeDisabled();
    fireEvent.change(screen.getByTestId('shot-width'), { target: { value: '1000' } });
    expect(screen.queryByTestId('shot-size-error')).toBeNull();
    expect(screen.getByTestId('export-run')).toBeEnabled();
  });

  it('shows a failed render as a message', async () => {
    viewCapture.capture = vi.fn(async () => {
      throw new CaptureError('This graphics card can draw at most 2048 px per side.');
    });
    render(<ExportDialog kind="view" onClose={() => undefined} />);
    fireEvent.click(screen.getByTestId('export-run'));
    expect(await screen.findByTestId('message')).toHaveTextContent(
      'Could not take the screenshot: This graphics card can draw at most 2048 px per side.',
    );
    expect(download).not.toHaveBeenCalled();
  });
});
