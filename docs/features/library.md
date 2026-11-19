# Library

Status: Partial. PRD: [Custom item library](../PRD.md#objects). Related: [materials.md](materials.md), [objects.md](objects.md), [glb-import.md](glb-import.md), [maker.md](maker.md), [projects-and-persistence.md](projects-and-persistence.md).

## Purpose

Any single object can be saved as a library item (name and category typed; tags are always empty). Items are stored in IndexedDB outside any project and listed in the Library panel (the Library item of the toolbar's Object menu, `open-library`). Placing an item creates a copy at the middle of the first room, either linked (follows the item) or detached. "Update library item from this object" rewrites the item and every linked copy's parts in one commit. A copy's Linked checkbox links or detaches it. Mirror is a per-copy setting.

Items can also be made in the 3D maker (the panel's "Open 3D maker" button), and a row made there has an "Edit in 3D maker" button; see [maker.md](maker.md).

Built: sharing across projects, linked and detached copies. Not built: thumbnails, tags, groups as items, rename or delete of items, search, placement at a clicked point.

## Data model

- `LibraryItem {id, name, category, tags, createdAt, dims, parts: PartTemplate[], mirrorX?, thumbnailAssetId?}` in [types.ts](../../packages/schema/src/types.ts); `libraryItemSchema` in [zod.ts](../../packages/schema/src/zod.ts). `thumbnailAssetId` is never set. `maker` is the editable shape list of an item made in the 3D maker (`makerSourceSchema`, at most 100 shapes); items without it parse as before. Such an item has one baked `mesh` part, so placement, linking and the signature treat it like an imported model.
- On the object: `libraryItemId` and `linkMode` (linked or detached) - see [objects.md](objects.md).
- Dexie table `library` (indexes `id, category`) in [db.ts](../../apps/web/src/persistence/db.ts).
- `useLibrary {items, set, upsert}` in [libraryStore.ts](../../apps/web/src/objects/library/libraryStore.ts).

## Code map

Schema:

- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts).

Persistence:

- [library.ts](../../apps/web/src/persistence/library.ts) - `putLibraryItem`, `listLibrary`, `getLibraryItem`. [db.ts](../../apps/web/src/persistence/db.ts), [load.ts](../../apps/web/src/persistence/load.ts) - items are read when a project opens.

Web objects:

- [actions.ts](../../apps/web/src/objects/actions.ts) - `libraryPartsOf`, `makeLibraryItem`, `placeLibraryItem`, `propagateLibraryItem`, `syncLinkedItems`.
- [presets.ts](../../apps/web/src/objects/presets.ts) - `newObjectFrom`.
- [LibraryPanel.tsx](../../apps/web/src/objects/library/LibraryPanel.tsx) - `LibraryPanel` (with the `maker-open` button and `library-edit-<name>` rows), `LibraryActions`.
- [libraryStore.ts](../../apps/web/src/objects/library/libraryStore.ts) - in-memory items.
- [ObjectInspector.tsx](../../apps/web/src/objects/ObjectInspector.tsx) - shows `LibraryActions` for non-group objects.

Web UI:

- [bootstrap.ts](../../apps/web/src/app/bootstrap.ts) - sets the store and calls `syncLinkedItems` on open. [Shell.tsx](../../apps/web/src/app/Shell.tsx), [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - panel toggle and button.

## Key flows

1. Save: "Save as library item" -> `makeLibraryItem` -> `putLibraryItem` -> `useLibrary.upsert` -> `commit("Link to library item")` sets `libraryItemId` and `linkMode: linked`.
2. Update: "Update library item from this object" -> `makeLibraryItem` with the existing id -> save -> `propagateLibraryItem`: targets linked copies whose part signature differs (the signature drops ids); one commit "Update <name>" rewrites their parts, reusing part ids by index.
3. Place: "Place linked" or "Place detached" -> `placeLibraryItem` (needs at least one room; `roomAt` gives the room under the point, and outside every room the copy gets no `roomId` or `variantId`) -> `newObjectFrom` -> `commit("Place <name>")`.
4. Open a project: `syncLinkedItems` finds every stale linked copy across all items and rewrites them in one commit, "Sync library items", with `record: false`: it updates the project, derived state and `change` and marks the project unsaved, but writes no history entry or journal row and leaves the cursor and redo branch alone. Autosave then saves the document and the cursor only. `propagateLibraryItem` (a user edit of an item) stays a normal recorded commit.

## Rules and invariants

- Detached copies are never touched by `propagateLibraryItem` or `syncLinkedItems`.
- Opening a project never changes the undo log.
- Mirror is not part of item parts; the signature ignores it. Placed copies take `mirrorX` from the item.
- Item `dims` come from the object's part union at save time. The item id is kept on update.
- Library data is global. Reads are zod-validated.

## Tests

- [actions.test.ts](../../apps/web/src/objects/actions.test.ts) - "library items": linked copy follows the item; a mirrored linked copy stays mirrored after reopen and update. "syncing on open": cursor and redo kept, two stale items in one commit; "objects outside every room": a library item placed outside has no room.
- [linked-library.spec.ts](../../e2e/linked-library.spec.ts) - a linked copy updates in two projects; mirror survives reload and update.
- [persistence.test.ts](../../apps/web/src/persistence/persistence.test.ts) - library rows.
- [LibraryPanel.test.tsx](../../apps/web/src/objects/library/LibraryPanel.test.tsx) - the open and edit buttons for the 3D maker. No tests for `libraryStore`.
- [maker.spec.ts](../../e2e/maker.spec.ts) - a maker item is placed linked and follows an edit.

## Known gaps and decisions

- "Update library item from this object" drops `maker` (see [maker.md](maker.md)): the item keeps its parts but can no longer be edited in the maker. The button asks for confirmation first when the item has a `maker` source.
- Groups cannot be saved: `makeLibraryItem` returns null for groups, and `LibraryPanel` ignores the null silently. The inspector hides the actions for groups.
- No thumbnails, tags, rename, delete or search. Category is free text. `dims` is stored but unused.
- A GLB library item placed in another project loads its bytes from IndexedDB on first render (see [glb-import.md](glb-import.md)); if the asset row is missing the part stays empty and an error is logged until the asset exists.
- Placement is always at a point inside the first room (its centre when that is inside), not at a click.
- Because the open-time sync is not recorded, an older undo entry can bring back stale part data for a linked copy until the next open re-syncs it.
