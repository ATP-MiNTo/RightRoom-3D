import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyProject, type LibraryItem } from '@rp/schema';
import { newMakerShape } from '@rp/geometry';
import { useAppView } from '../../app/appViewStore';
import * as libraryPersistence from '../../persistence/library';
import { drawWall } from '../../store/actions';
import { useProjectStore } from '../../store/projectStore';
import { addPreset, makeLibraryItem } from '../actions';
import { DROP_MAKER_MESSAGE, LibraryActions, LibraryPanel } from './LibraryPanel';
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
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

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

describe('Update library item from this object', () => {
  const setup = (withMaker: boolean) => {
    useProjectStore.getState().loadProject(createEmptyProject('Test'));
    drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
    drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
    drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
    drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
    const id = addPreset('cabinet', 2000, 1800)!;
    const made = makeLibraryItem(useProjectStore.getState().project, id, {
      name: 'Cab',
      category: 'furniture',
      tags: [],
    })!;
    const stored: LibraryItem = withMaker
      ? { ...made, maker: { version: 1, shapes: [newMakerShape('box', 'b')] } }
      : made;
    useLibrary.setState({ items: [stored] });
    useProjectStore.getState().commit('Link', (d) => {
      d.objects[id]!.libraryItemId = stored.id;
      d.objects[id]!.linkMode = 'linked';
    });
    render(<LibraryActions objectId={id} />);
    return stored;
  };
  const putSpy = () => vi.spyOn(libraryPersistence, 'putLibraryItem').mockResolvedValue();

  it('asks first for a maker item, and cancel leaves it unchanged', async () => {
    const stored = setup(true);
    const put = putSpy();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    fireEvent.click(screen.getByTestId('library-update'));
    expect(confirm).toHaveBeenCalledWith(DROP_MAKER_MESSAGE);
    expect(DROP_MAKER_MESSAGE).toBe(
      'This item was made in the 3D maker. Updating it from this object means it can no longer be edited in the maker.',
    );
    await Promise.resolve();
    expect(put).not.toHaveBeenCalled();
    expect(useLibrary.getState().items[0]).toBe(stored);
  });

  it('drops the maker source when confirmed', async () => {
    setup(true);
    putSpy();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByTestId('library-update'));
    await waitFor(() => expect(useLibrary.getState().items[0]!.maker).toBeUndefined());
  });

  it('does not ask for an item without a maker source', async () => {
    setup(false);
    putSpy();
    const confirm = vi.spyOn(window, 'confirm');
    fireEvent.click(screen.getByTestId('library-update'));
    await waitFor(() => expect(libraryPersistence.putLibraryItem).toHaveBeenCalled());
    expect(confirm).not.toHaveBeenCalled();
  });
});
