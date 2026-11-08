import { useState } from 'react';
import { useAppView } from '../../app/appViewStore';
import type { Id } from '@rp/schema';
import { CheckWithHint, FieldLabel, hintIdFor } from '../../app/InfoHint';
import { getDb } from '../../persistence/db';
import { putLibraryItem } from '../../persistence/library';
import { guarded } from '../../persistence/storage';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { makeLibraryItem, placeLibraryItem, propagateLibraryItem } from '../actions';
import { useLibrary } from './libraryStore';
import { defaultPlacement } from '../defaultPlacement';

export const DROP_MAKER_MESSAGE =
  'This item was made in the 3D maker. Updating it from this object means it can no longer be edited in the maker.';

/** Save-as-item and update-item controls shown in the object inspector. */
export function LibraryActions({ objectId }: { objectId: Id }) {
  const obj = useProjectStore((s) => s.project.objects[objectId]);
  const items = useLibrary((s) => s.items);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('furniture');
  if (!obj) return null;
  const linked = obj.libraryItemId ? items.find((i) => i.id === obj.libraryItemId) : undefined;

  const save = async (item: ReturnType<typeof makeLibraryItem>) => {
    if (!item) return;
    await guarded('Could not save the library item', () => putLibraryItem(getDb(), item));
    useLibrary.getState().upsert(item);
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
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        />
      </div>
      <button
        type="button"
        data-testid="library-save"
        onClick={() => {
          const p = useProjectStore.getState().project;
          const item = makeLibraryItem(p, objectId, {
            name: name.trim() || obj.name,
            category,
            tags: [],
          });
          void save(item).then(() => {
            if (!item) return;
            useProjectStore.getState().commit('Link to library item', (d) => {
              const o = d.objects[objectId]!;
              o.libraryItemId = item.id;
              o.linkMode = 'linked';
            });
          });
        }}
      >
        Save as library item
      </button>
      {linked && obj.linkMode === 'linked' && (
        <button
          type="button"
          data-testid="library-update"
          onClick={() => {
            if (linked.maker && !window.confirm(DROP_MAKER_MESSAGE)) return;
            const p = useProjectStore.getState().project;
            const item = makeLibraryItem(
              p,
              objectId,
              { name: linked.name, category: linked.category, tags: linked.tags },
              linked.id,
            );
            if (!item) return;
            void save(item).then(() => propagateLibraryItem(item));
          }}
        >
          Update library item from this object
        </button>
      )}
      {obj.libraryItemId && (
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

/** The shared library: place items as linked or detached copies. */
export function LibraryPanel() {
  const items = useLibrary((s) => s.items);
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
      {items.length === 0 && (
        <p className="hint">Save an object as a library item to reuse it in any project.</p>
      )}
      <ul>
        {items.map((item) => (
          <li key={item.id} data-testid={`library-item-${item.name}`}>
            <span>
              {item.name} <small>({item.category})</small>
            </span>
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
          </li>
        ))}
      </ul>
    </section>
  );
}
