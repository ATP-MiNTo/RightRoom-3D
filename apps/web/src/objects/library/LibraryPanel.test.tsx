import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyProject, type LibraryItem } from '@rp/schema';
import { newMakerShape } from '@rp/geometry';
import { useAppView } from '../../app/appViewStore';
import { RoomPlannerDb, setDbForTests } from '../../persistence/db';
import * as libraryPersistence from '../../persistence/library';
import { drawWall } from '../../store/actions';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import {
  addPreset,
  groupObjects,
  makeLibraryItem,
  placeLibraryItem,
  rotateObjects,
} from '../actions';
import {
  deleteItemMessage,
  DROP_MAKER_MESSAGE,
  LibraryActions,
  LibraryPanel,
} from './LibraryPanel';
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

describe('LibraryPanel search, details and delete', () => {
  let db: RoomPlannerDb;
  let n = 0;
  const tagged = (name: string, category: string, tags: string[]): LibraryItem => ({
    ...item(name),
    category,
    tags,
  });

  beforeEach(async () => {
    db = new RoomPlannerDb(`panel-test-${n++}`);
    setDbForTests(db);
    useUiStore.setState({ message: '' });
    const items = [
      tagged('Shelf 10', 'storage', ['oak']),
      tagged('Shelf 2', 'storage', ['pine']),
      tagged('Kitchen cabinet', 'furniture', ['kitchen', 'white']),
    ];
    await db.library.bulkPut(items);
    useLibrary.setState({ items });
  });
  afterEach(async () => {
    setDbForTests(null);
    db.close();
    await db.delete();
  });
  const rows = () =>
    Array.from(screen.getByTestId('library-list').querySelectorAll(':scope > li'), (li) =>
      li.getAttribute('data-testid'),
    );

  it('lists items by name and filters by text over name, category and tags', async () => {
    render(<LibraryPanel />);
    expect(rows()).toEqual([
      'library-item-Kitchen cabinet',
      'library-item-Shelf 2',
      'library-item-Shelf 10',
    ]);
    fireEvent.change(screen.getByTestId('library-search'), { target: { value: 'OAK' } });
    await waitFor(() => expect(rows()).toEqual(['library-item-Shelf 10']));
    expect(screen.getByTestId('library-count')).toHaveTextContent('1 of 3 items');
    fireEvent.change(screen.getByTestId('library-search'), { target: { value: 'kitch' } });
    await waitFor(() => expect(rows()).toEqual(['library-item-Kitchen cabinet']));
    fireEvent.change(screen.getByTestId('library-search'), { target: { value: 'nothing' } });
    await waitFor(() =>
      expect(screen.getByTestId('library-count')).toHaveTextContent('No items match.'),
    );
  });

  it('filters by category', () => {
    render(<LibraryPanel />);
    const select = screen.getByTestId('library-category-filter');
    expect([...select.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      'All categories',
      'furniture',
      'storage',
    ]);
    fireEvent.change(select, { target: { value: 'storage' } });
    expect(rows()).toEqual(['library-item-Shelf 2', 'library-item-Shelf 10']);
  });

  it('shows tags as chips and a placeholder thumbnail for an item without one', () => {
    render(<LibraryPanel />);
    const chips = screen.getByTestId('library-tags-Kitchen cabinet');
    expect([...chips.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      'kitchen',
      'white',
    ]);
    expect(screen.getByTestId('library-thumb-Kitchen cabinet')).toHaveAttribute(
      'data-state',
      'placeholder',
    );
  });

  it('keeps the placeholder when a stored thumbnail cannot be shown (no object URLs in jsdom)', async () => {
    useLibrary.setState({ items: [{ ...item('Lamp'), thumbnailAssetId: 'missing-asset' }] });
    render(<LibraryPanel />);
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByTestId('library-thumb-Lamp')).toHaveAttribute('data-state', 'placeholder');
  });

  it('renames and retags an item without a history entry, and Cancel changes nothing', async () => {
    useProjectStore.getState().loadProject(createEmptyProject('Test'));
    const seq = useProjectStore.getState().history.lastSeq;
    render(<LibraryPanel />);
    fireEvent.click(screen.getByTestId('library-meta-Shelf 2'));
    fireEvent.change(screen.getByTestId('library-meta-name'), { target: { value: 'Other' } });
    fireEvent.click(screen.getByTestId('library-meta-cancel'));
    expect(screen.queryByTestId('library-meta-form')).toBeNull();
    expect(useLibrary.getState().items.find((i) => i.id === 'id-Shelf 2')!.name).toBe('Shelf 2');

    fireEvent.click(screen.getByTestId('library-meta-Shelf 2'));
    fireEvent.change(screen.getByTestId('library-meta-name'), {
      target: { value: ' Pine shelf ' },
    });
    fireEvent.change(screen.getByTestId('library-meta-tags'), {
      target: { value: 'pine, tall, Pine' },
    });
    fireEvent.click(screen.getByTestId('library-meta-save'));
    await waitFor(() => expect(screen.getByTestId('library-item-Pine shelf')).toBeInTheDocument());
    const stored = await db.library.get('id-Shelf 2');
    expect(stored).toMatchObject({ name: 'Pine shelf', tags: ['pine', 'tall'] });
    expect(useProjectStore.getState().history.lastSeq).toBe(seq);
  });

  it('does not save an empty name', () => {
    render(<LibraryPanel />);
    fireEvent.click(screen.getByTestId('library-meta-Shelf 2'));
    fireEvent.change(screen.getByTestId('library-meta-name'), { target: { value: '  ' } });
    expect(screen.getByTestId('library-meta-save')).toBeDisabled();
  });

  it('asks before deleting; Cancel keeps the item', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<LibraryPanel />);
    fireEvent.click(screen.getByTestId('library-delete-Shelf 2'));
    expect(confirm).toHaveBeenCalledWith(deleteItemMessage('Shelf 2'));
    await Promise.resolve();
    expect(useLibrary.getState().items).toHaveLength(3);
    expect(await db.library.count()).toBe(3);
  });

  it('deletes the item and detaches its copies in the open project', async () => {
    useProjectStore.getState().loadProject(createEmptyProject('Test'));
    drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
    drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
    drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
    drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
    const src = addPreset('cabinet', 2000, 1800)!;
    const made = makeLibraryItem(useProjectStore.getState().project, src, {
      name: 'Cab',
      category: 'furniture',
      tags: [],
    })!;
    await db.library.put(made);
    useLibrary.getState().upsert(made);
    const copy = placeLibraryItem(made, 1000, 1000, 'linked')!;
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<LibraryPanel />);
    fireEvent.click(screen.getByTestId('library-delete-Cab'));
    await waitFor(() => expect(screen.queryByTestId('library-item-Cab')).toBeNull());
    expect(await db.library.get(made.id)).toBeUndefined();
    const o = useProjectStore.getState().project.objects[copy]!;
    expect('libraryItemId' in o).toBe(false);
    expect(o.linkMode).toBe('detached');
    expect(o.name).toBe('Cab');
  });

  it('keeps 150 items in one scrolling list', () => {
    useLibrary.setState({
      items: Array.from({ length: 150 }, (_, i) => tagged(`Item ${i}`, `cat ${i % 7}`, [`t${i}`])),
    });
    render(<LibraryPanel />);
    expect(rows()).toHaveLength(150);
    expect(rows()[0]).toBe('library-item-Item 0');
    expect(rows()[2]).toBe('library-item-Item 2');
    expect(screen.getByTestId('library-list')).toHaveClass('library-list');
  });
});

describe('LibraryActions for a group and with tags', () => {
  let db: RoomPlannerDb;
  let n = 0;
  beforeEach(() => {
    db = new RoomPlannerDb(`actions-test-${n++}`);
    setDbForTests(db);
    useLibrary.setState({ items: [] });
    useUiStore.setState({ message: '' });
    useProjectStore.getState().loadProject(createEmptyProject('Test'));
    drawWall({ x: 0, y: 0 }, { x: 4100, y: 0 }, 100);
    drawWall({ x: 4100, y: 0 }, { x: 4100, y: 3600 }, 100);
    drawWall({ x: 4100, y: 3600 }, { x: 0, y: 3600 }, 100);
    drawWall({ x: 0, y: 3600 }, { x: 0, y: 0 }, 100);
  });
  afterEach(async () => {
    setDbForTests(null);
    db.close();
    await db.delete();
  });

  it('saves an object with its tags and links it', async () => {
    const id = addPreset('cabinet', 2000, 1800)!;
    render(<LibraryActions objectId={id} />);
    fireEvent.change(screen.getByTestId('library-name'), { target: { value: 'Cab' } });
    fireEvent.change(screen.getByTestId('library-tags'), { target: { value: 'oak, kitchen' } });
    fireEvent.click(screen.getByTestId('library-save'));
    await waitFor(() =>
      expect(useProjectStore.getState().project.objects[id]!.linkMode).toBe('linked'),
    );
    expect(useLibrary.getState().items[0]).toMatchObject({ name: 'Cab', tags: ['oak', 'kitchen'] });
  });

  it('saves a group as one item without linking the group', async () => {
    const a = addPreset('cabinet', 1500, 1800)!;
    const b = addPreset('box', 2600, 1800)!;
    const gid = groupObjects([a, b])!;
    render(<LibraryActions objectId={gid} />);
    expect(screen.getByTestId('library-save')).toHaveTextContent('Save group as one library item');
    expect(screen.queryByTestId('library-linked')).toBeNull();
    fireEvent.change(screen.getByTestId('library-name'), { target: { value: 'Pair' } });
    fireEvent.click(screen.getByTestId('library-save'));
    await waitFor(() => expect(useLibrary.getState().items).toHaveLength(1));
    const saved = useLibrary.getState().items[0]!;
    expect(saved.parts).toHaveLength(
      useProjectStore.getState().project.objects[a]!.partIds.length + 1,
    );
    expect(useUiStore.getState().message).toBe('Saved Pair to the library.');
    expect(useProjectStore.getState().project.objects[gid]!.libraryItemId).toBeUndefined();
    expect(await db.library.count()).toBe(1);
  });

  it('refuses a group it cannot bake, with the reason', async () => {
    const a = addPreset('cabinet', 1500, 1800)!;
    const b = addPreset('box', 2600, 1800)!;
    rotateObjects([b], 45);
    const gid = groupObjects([a, b])!;
    render(<LibraryActions objectId={gid} />);
    fireEvent.click(screen.getByTestId('library-save'));
    await waitFor(() => expect(useUiStore.getState().message).toContain('steps of 90 degrees'));
    expect(useLibrary.getState().items).toHaveLength(0);
  });
});
