import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { createEmptyProject } from '@rp/schema';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

vi.mock('./glbImport', () => ({
  TRIANGLE_LIMIT: 100_000,
  inspectGlb: vi.fn(() => Promise.resolve({ bounds: { w: 1, d: 0, h: 1 }, triangles: 12 })),
}));

const { ImportGlb } = await import('./ImportGlb');

beforeEach(() => {
  useProjectStore.getState().loadProject(createEmptyProject('Test'));
  useUiStore.setState({ message: '' });
});

describe('ImportGlb with a flat model', () => {
  it('shows an alert naming the axis and keeps the dialog open', async () => {
    render(<ImportGlb />);
    const file = new File([new Uint8Array([1, 2, 3])], 'flat.glb');
    fireEvent.change(screen.getByTestId('import-glb-input'), { target: { files: [file] } });
    expect(await screen.findByTestId('glb-dialog')).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('glb-d'), { target: { value: '90' } });
    fireEvent.click(screen.getByTestId('glb-confirm'));

    const alert = await screen.findByText(/depth/i, { selector: '[role="alert"]' });
    expect(alert).toHaveTextContent(/no size along its depth/i);
    expect(screen.getByTestId('glb-dialog')).toBeInTheDocument();
    expect(Object.keys(useProjectStore.getState().project.objects)).toHaveLength(0);
  });
});
