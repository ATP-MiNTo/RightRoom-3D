import { memo, useDeferredValue, useMemo, useState } from 'react';
import { useAppView } from '../../app/appViewStore';
import { askConfirm } from '../../app/ask';
import type { Id, LibraryItem } from '@rp/schema';
import { CheckWithHint, FieldLabel, hintIdFor } from '../../app/InfoHint';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import {
  makeGroupLibraryItem,
  makeLibraryItem,
  placeLibraryItem,
  propagateLibraryItem,
} from '../actions';
import { useLibrary } from './libraryStore';
import { editLibraryItem, removeLibraryItem, storeLibraryItem } from './libraryOps';
import { filterLibrary, formatTags, libraryCategories, parseTags } from './search';
import { useLibraryThumbnail } from './thumbnail';
import { defaultPlacement } from '../defaultPlacement';

export const DROP_MAKER_MESSAGE =
  'This item was made in the 3D maker. Updating it from this object means it can no longer be edited in the maker.';

export const deleteItemMessage = (name: string): string =>
  `Delete "${name}" from the library? Copies already placed keep their shape and become independent objects.`;

/** Rewrites a library item from the object, if the object is still linked to it. */
function updateLibraryItem(objectId: Id, itemId: Id): void {
  const p = useProjectStore.getState().project;
  const linked = useLibrary.getState().items.find((i) => i.id === itemId);
  const obj = p.objects[objectId];
  if (!linked || obj?.libraryItemId !== itemId || obj.linkMode !== 'linked') return;
  const item = makeLibraryItem(
    p,
    objectId,
    { name: linked.name, category: linked.category, tags: linked.tags },
    linked.id,
  );
  if (!item) return;
  void storeLibraryItem({ ...item, createdAt: linked.createdAt }, { thumbnail: true }).then(
    (stored) => {
      if (stored) propagateLibraryItem(stored);
    },
  );
}

/** Save-as-item and update-item controls shown in the object inspector, for objects and groups. */
export function LibraryActions({ objectId }: { objectId: Id }) {
  const obj = useProjectStore((s) => s.project.objects[objectId]);
  const linked = useLibrary((s) =>
    obj?.libraryItemId ? s.items.find((i) => i.id === obj.libraryItemId) : undefined,
  );
  const [name, setName] = useState('');
  const [category, setCategory] = useState('furniture');
  const [tags, setTags] = useState('');
  if (!obj) return null;
  const isGroup = !!obj.childObjectIds;

  const saveNew = async () => {
    const p = useProjectStore.getState().project;
    const meta = { name: name.trim() || obj.name, category, tags: parseTags(tags) };
    if (isGroup) {
      // a group becomes one plain item; the group itself is not linked to it
      const made = makeGroupLibraryItem(p, objectId, meta);
      if (typeof made === 'string') {
        useUiStore.getState().setMessage(made);
        return;
      }
      const stored = await storeLibraryItem(made, { thumbnail: true });
      if (stored) useUiStore.getState().setMessage(`Saved ${stored.name} to the library.`);
      return;
    }
    const made = makeLibraryItem(p, objectId, meta);
    if (!made) return;
    const stored = await storeLibraryItem(made, { thumbnail: true });
    if (!stored) return;
    useProjectStore.getState().commit('Link to library item', (d) => {
      const o = d.objects[objectId];
      if (!o) return;
      o.libraryItemId = stored.id;
      o.linkMode = 'linked';
    });
  };

  return (
    <fieldset aria-label="Library">
      <legend>Library</legend>
      <div className="field">
        <FieldLabel htmlFor="item-name" hint="library-name">
          Item name
        </FieldLabel>
        <input
          id="item-name"
          aria-describedby={hintIdFor('item-name')}
          data-testid="library-name"
          value={name}
          placeholder={obj.name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="field">
        <FieldLabel htmlFor="item-category" hint="library-category">
          Category
        </FieldLabel>
        <input
          id="item-category"
          aria-describedby={hintIdFor('item-category')}
          data-testid="library-category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        />
      </div>
      <div className="field">
        <FieldLabel htmlFor="item-tags" hint="library-tags">
          Tags
        </FieldLabel>
        <input
          id="item-tags"
          aria-describedby={hintIdFor('item-tags')}
          data-testid="library-tags"
          value={tags}
          placeholder="kitchen, oak"
          onChange={(e) => setTags(e.target.value)}
        />
      </div>
      <div className="button-row">
        <button type="button" data-testid="library-save" onClick={() => void saveNew()}>
          {isGroup ? 'Save group as one library item' : 'Save as library item'}
        </button>
      </div>
      {!isGroup && linked && obj.linkMode === 'linked' && (
        <div className="button-row">
          <button
            type="button"
            data-testid="library-update"
            onClick={() => {
              if (!linked.maker) updateLibraryItem(objectId, linked.id);
              else
                void askConfirm(DROP_MAKER_MESSAGE).then((ok) => {
                  if (ok) updateLibraryItem(objectId, linked.id);
                });
            }}
          >
            Update library item from this object
          </button>
        </div>
      )}
      {!isGroup && obj.libraryItemId && (
        <CheckWithHint
          hint="library-linked"
          label="linked to library item"
          controlId="library-linked"
        >
          <label className="check">
            <input
              type="checkbox"
              id="library-linked"
              aria-describedby={hintIdFor('library-linked')}
              data-testid="library-linked"
              checked={obj.linkMode === 'linked'}
              onChange={(e) =>
                useProjectStore
                  .getState()
                  .commit(e.target.checked ? 'Link to library' : 'Detach from library', (d) => {
                    d.objects[objectId]!.linkMode = e.target.checked ? 'linked' : 'detached';
                  })
              }
            />
            Linked to library item
          </label>
        </CheckWithHint>
      )}
    </fieldset>
  );
}

/** The item's stored top-down thumbnail, or a neutral placeholder while none is available. */
function LibraryThumb({ hash, name }: { hash: string | undefined; name: string }) {
  const url = useLibraryThumbnail(hash);
  return url ? (
    <img
      className="library-thumb"
      src={url}
      alt=""
      width={40}
      height={40}
      data-testid={`library-thumb-${name}`}
      data-state="image"
    />
  ) : (
    <span
      className="library-thumb placeholder"
      aria-hidden="true"
      data-testid={`library-thumb-${name}`}
      data-state="placeholder"
    />
  );
}

/** Inline editor for an item's name, category and tags. */
function DetailsEditor({ item, onDone }: { item: LibraryItem; onDone: () => void }) {
  const [name, setName] = useState(item.name);
  const [category, setCategory] = useState(item.category);
  const [tags, setTags] = useState(formatTags(item.tags));
  const fid = `library-meta-${item.id}`;
  return (
    <form
      className="library-meta"
      data-testid="library-meta-form"
      onSubmit={(e) => {
        e.preventDefault();
        void editLibraryItem(item.id, { name, category, tags: parseTags(tags) }).then((r) => {
          if (r) onDone();
        });
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onDone();
        }
      }}
    >
      <div className="field">
        <label htmlFor={`${fid}-name`}>Name</label>
        <input
          id={`${fid}-name`}
          data-testid="library-meta-name"
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor={`${fid}-category`}>Category</label>
        <input
          id={`${fid}-category`}
          data-testid="library-meta-category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor={`${fid}-tags`}>Tags</label>
        <input
          id={`${fid}-tags`}
          data-testid="library-meta-tags"
          value={tags}
          placeholder="kitchen, oak"
          onChange={(e) => setTags(e.target.value)}
        />
      </div>
      <div className="library-row-buttons">
        <button type="submit" data-testid="library-meta-save" disabled={!name.trim()}>
          Save
        </button>
        <button type="button" data-testid="library-meta-cancel" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** One library row. It takes the item only, so it re-renders when that item changes. */
const LibraryRow = memo(function LibraryRow({ item }: { item: LibraryItem }) {
  const [editing, setEditing] = useState(false);
  return (
    <li className="library-row" data-testid={`library-item-${item.name}`}>
      <LibraryThumb hash={item.thumbnailAssetId} name={item.name} />
      <div className="library-row-body">
        <div className="library-row-title" title={item.name}>
          {item.name} <small>({item.category})</small>
        </div>
        {item.tags.length > 0 && (
          <ul className="library-tags" aria-label="Tags" data-testid={`library-tags-${item.name}`}>
            {item.tags.map((t) => (
              <li key={t} className="library-tag">
                {t}
              </li>
            ))}
          </ul>
        )}
        {editing ? (
          <DetailsEditor item={item} onDone={() => setEditing(false)} />
        ) : (
          <div className="library-row-buttons">
            {(['linked', 'detached'] as const).map((mode) => (
              <button
                type="button"
                key={mode}
                data-testid={`place-${mode}-${item.name}`}
                onClick={() => {
                  const at = defaultPlacement();
                  const id = placeLibraryItem(item, at.x, at.z, mode);
                  if (id) useUiStore.getState().select('object', [id]);
                }}
              >
                Place {mode}
              </button>
            ))}
            {item.maker && (
              <button
                type="button"
                data-testid={`library-edit-${item.name}`}
                onClick={() => useAppView.getState().openMaker(item.id)}
              >
                Edit in 3D maker
              </button>
            )}
            <button
              type="button"
              data-testid={`library-meta-${item.name}`}
              aria-label={`Rename or tag ${item.name}`}
              onClick={() => setEditing(true)}
            >
              Edit details
            </button>
            <button
              type="button"
              data-testid={`library-delete-${item.name}`}
              aria-label={`Delete ${item.name} from the library`}
              onClick={() => {
                void askConfirm(deleteItemMessage(item.name)).then((ok) => {
                  if (ok && useLibrary.getState().items.some((i) => i.id === item.id))
                    void removeLibraryItem(item.id);
                });
              }}
            >
              Delete
            </button>
          </div>
        )}
      </div>
    </li>
  );
});

/** The shared library: search, filter, place, rename, tag and delete items. */
export function LibraryPanel() {
  const items = useLibrary((s) => s.items);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const deferredQuery = useDeferredValue(query);
  const categories = useMemo(() => libraryCategories(items), [items]);
  // a category that no longer exists (its last item was deleted or renamed) shows everything
  const activeCategory = categories.some((c) => c.toLowerCase() === category.toLowerCase())
    ? category
    : '';
  const shown = useMemo(
    () => filterLibrary(items, deferredQuery, activeCategory),
    [items, deferredQuery, activeCategory],
  );
  const filtering = deferredQuery.trim() !== '' || activeCategory !== '';
  return (
    <section aria-label="Library" className="library" data-testid="library-panel">
      <div className="library-header">
        <h3>Library</h3>
        <button
          type="button"
          data-testid="maker-open"
          title="Build a shape from boxes, cylinders and spheres"
          onClick={() => useAppView.getState().openMaker()}
        >
          Open 3D maker
        </button>
      </div>
      {items.length === 0 ? (
        <p className="hint">Save an object as a library item to reuse it in any project.</p>
      ) : (
        <div className="library-filters">
          <input
            type="search"
            aria-label="Search the library"
            placeholder="Search name, category or tag"
            data-testid="library-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            aria-label="Category"
            data-testid="library-category-filter"
            value={activeCategory}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      )}
      {filtering && (
        <p className="hint" data-testid="library-count" aria-live="polite">
          {shown.length === 0 ? 'No items match.' : `${shown.length} of ${items.length} items`}
        </p>
      )}
      <ul className="library-list" data-testid="library-list">
        {shown.map((item) => (
          <LibraryRow key={item.id} item={item} />
        ))}
      </ul>
    </section>
  );
}
