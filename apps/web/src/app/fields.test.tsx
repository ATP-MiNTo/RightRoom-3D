import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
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
