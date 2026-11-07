import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LibraryItem } from '@rp/schema';
import { newMakerShape } from '@rp/geometry';
import { useAppView } from '../../app/appViewStore';
import { LibraryPanel } from './LibraryPanel';
import { useLibrary } from './libraryStore';

const item = (name: string, maker?: LibraryItem['maker']): LibraryItem => ({
  id: `id-${name}`,
  name,
  category: 'furniture',
  tags: [],
  createdAt: 'now',
  dims: { w: 1, d: 1, h: 1 },
  parts: [],
  ...(maker ? { maker } : {}),
});

beforeEach(() => {
  useAppView.setState({ view: 'design', itemId: null });
  useLibrary.setState({
    items: [item('Imported'), item('Stool', { version: 1, shapes: [newMakerShape('box', 'b')] })],
  });
});
afterEach(cleanup);

describe('LibraryPanel and the 3D maker', () => {
  it('opens the maker for a new shape from the header', () => {
    render(<LibraryPanel />);
    fireEvent.click(screen.getByTestId('maker-open'));
    expect(useAppView.getState()).toMatchObject({ view: 'maker', itemId: null });
  });

  it('offers Edit only on rows made in the maker, and edits that item', () => {
    render(<LibraryPanel />);
    expect(screen.queryByTestId('library-edit-Imported')).toBeNull();
    fireEvent.click(screen.getByTestId('library-edit-Stool'));
    expect(useAppView.getState()).toMatchObject({ view: 'maker', itemId: 'id-Stool' });
  });
});
