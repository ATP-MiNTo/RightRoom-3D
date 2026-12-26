import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Dialog } from './Dialog';

describe('Dialog', () => {
  it('has the title, one Close button before the body and the footer after it', () => {
    const onClose = vi.fn();
    render(
      <Dialog label="Things" title="All things" onClose={onClose} footer={<button>Save</button>}>
        <button>Inside</button>
      </Dialog>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Things' });
    expect(screen.getByRole('heading', { name: 'All things' })).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Close',
      'Inside',
      'Save',
    ]);
    expect(dialog).toContainElement(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('passes the test ids, extra class and key handler on, and can disable Close', () => {
    const onClose = vi.fn();
    const onKeyDown = vi.fn();
    render(
      <Dialog
        label="Busy"
        title="Busy"
        className="wide"
        data-testid="busy"
        closeTestId="busy-close"
        closeDisabled
        onClose={onClose}
        onKeyDown={onKeyDown}
      >
        text
      </Dialog>,
    );
    expect(screen.getByTestId('busy')).toHaveClass('dialog', 'wide');
    expect(screen.getByTestId('busy-close')).toBeDisabled();
    fireEvent.keyDown(screen.getByTestId('busy'), { key: 'Escape' });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    // Escape is the using dialog's business
    expect(onClose).not.toHaveBeenCalled();
  });
});
