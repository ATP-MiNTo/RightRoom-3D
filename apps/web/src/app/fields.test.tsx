import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { LengthField } from './fields';

describe('LengthField', () => {
  it('shows the stored length through the shared formatter', () => {
    render(<LengthField label="Width" value={355} onCommit={() => undefined} testId="w" />);
    expect(screen.getByTestId('w')).toHaveValue('35.5');
  });

  it('shows whole centimetres without a decimal and negatives with their sign', () => {
    render(
      <>
        <LengthField label="A" value={3550} onCommit={() => undefined} testId="a" />
        <LengthField label="B" value={-25} onCommit={() => undefined} testId="b" />
      </>,
    );
    expect(screen.getByTestId('a')).toHaveValue('355');
    expect(screen.getByTestId('b')).toHaveValue('-2.5');
  });
});

describe('LengthField with a hint', () => {
  it('stays labelled and still commits typed text on Enter', () => {
    const onCommit = vi.fn();
    render(<LengthField label="Thickness" value={100} onCommit={onCommit} hint="wall-thickness" />);
    const input = screen.getByLabelText('Thickness');
    fireEvent.change(input, { target: { value: '12' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCommit).toHaveBeenCalledWith(120);
    expect(input).toHaveAccessibleDescription(/how thick the wall is/i);
  });

  it('keeps focus in the input when the icon is hovered', () => {
    render(
      <LengthField
        label="Thickness"
        value={100}
        onCommit={() => undefined}
        hint="wall-thickness"
      />,
    );
    const input = screen.getByLabelText('Thickness');
    input.focus();
    fireEvent.mouseEnter(screen.getByTestId('hint-wall-thickness'));
    expect(input).toHaveFocus();
  });

  it('does not change the value when the icon is clicked', () => {
    const onCommit = vi.fn();
    render(<LengthField label="Thickness" value={100} onCommit={onCommit} hint="wall-thickness" />);
    fireEvent.click(screen.getByTestId('hint-wall-thickness'));
    expect(screen.getByLabelText('Thickness')).toHaveValue('10');
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('names a changing label by the property', () => {
    render(
      <LengthField
        label="Length in Room 2 (inner face)"
        value={100}
        onCommit={() => undefined}
        hint="wall-length"
        hintLabel="length"
      />,
    );
    expect(screen.getByRole('button', { name: 'About length' })).toBeInTheDocument();
  });
});
