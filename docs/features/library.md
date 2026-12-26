# Library

Status: Partial. PRD: [Custom item library](../PRD.md#objects). Related: [materials.md](materials.md), [objects.md](objects.md), [glb-import.md](glb-import.md), [maker.md](maker.md), [projects-and-persistence.md](projects-and-persistence.md), [items-panel.md](items-panel.md).

## Purpose

Any single object, or a group, can be saved as a library item with a name, a category and tags. Items are stored in IndexedDB outside any project and listed in the Library panel (the Library item of the toolbar's Object menu, `open-library`). Placing an item creates a copy at the middle of the first room, either linked (follows the item) or detached. "Update library item from this object" rewrites the item and every linked copy's parts in one commit. A copy's Linked checkbox links or detaches it. Mirror is a per-copy setting.

The panel has a search box and a category filter, lists the items by name in a list that scrolls on its own, and shows each item's top-down thumbnail, its category and its tags as chips. Each row places the item (linked or detached), renames and retags it ("Edit details"), and deletes it after a confirmation. Deleting an item turns its copies into plain detached objects: at once in the open project, and in any other project when it is next opened.

Items can also be made in the 3D maker (the panel's "Open 3D maker" button), and a row made there has an "Edit in 3D maker" button; see [maker.md](maker.md).

Built: sharing across projects, linked and detached copies, tags, search and category filter, thumbnails, rename, delete, groups as items. Not built: placement at a clicked point, sort options, tag suggestions, a thumbnail drawn from the 3D model.

## Data model

- `LibraryItem {id, name, category, tags, createdAt, dims, parts: PartTemplate[], mirrorX?, thumbnailAssetId?, maker?}` in [types.ts](../../packages/schema/src/types.ts); `libraryItemSchema` in [zod.ts](../../packages/schema/src/zod.ts). No schema change: `tags` and `thumbnailAssetId` existed already, so older items parse unchanged and show a placeholder thumbnail.
- `tags`: trimmed, inner spaces collapsed, no empty or case-duplicate tags, at most 20 of at most 40 characters each (`parseTags`).
- `thumbnailAssetId`: the SHA-256 of a 96 x 96 PNG in the `assets` table (content addressed, so items that draw the same share one row). Absent when no thumbnail could be drawn.
- `maker` is the editable shape list of an item made in the 3D maker (`makerSourceSchema`, at most 100 shapes); items without it parse as before. Such an item has one baked `mesh` part, so placement, linking and the signature treat it like an imported model.
- An item saved from a group is an ordinary item: its parts are the members' parts baked into one list (see Key flows), with no `mirrorX` and no record of the group.
- On the object: `libraryItemId` and `linkMode` (linked or detached) - see [objects.md](objects.md). A copy whose item was deleted has no `libraryItemId` key (deleted, never undefined) and `linkMode: 'detached'`.
- Dexie table `library` (indexes `id, category`) in [db.ts](../../apps/web/src/persistence/db.ts). No new index and no Dexie version bump: search runs over the items in memory.
- `useLibrary {items, set, upsert, remove}` in [libraryStore.ts](../../apps/web/src/objects/library/libraryStore.ts). `upsert` replaces an item in place, so the other items keep their identity and their rows do not re-render.
- Panel state (search text, category filter, which row is being edited) is local to the panel and never saved.

## Code map

Schema:

- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts).

Geometry (pure):

- [flattenGroup.ts](../../packages/geometry/src/flattenGroup.ts) - `flattenGroup(members, centre)`: bakes a group's members into one part list; `shapeExtent` (also used by `partBox`), `templatesBox`.

Persistence:

- [library.ts](../../apps/web/src/persistence/library.ts) - `putLibraryItem` (one read-write transaction over `library`, `materials` and `assets`; deletes the thumbnail the item no longer uses when nothing else names it), `deleteLibraryItem` (the row and its unused thumbnail in one transaction), `listLibrary`, `getLibraryItem`. [db.ts](../../apps/web/src/persistence/db.ts), [load.ts](../../apps/web/src/persistence/load.ts) - items are read when a project opens.

Web objects:

- [actions.ts](../../apps/web/src/objects/actions.ts) - `libraryPartsOf`, `makeLibraryItem`, `makeGroupLibraryItem`, `placeLibraryItem`, `propagateLibraryItem`, `detachLibraryCopies`, `syncLinkedItems`.
- [presets.ts](../../apps/web/src/objects/presets.ts) - `newObjectFrom`.
- [LibraryPanel.tsx](../../apps/web/src/objects/library/LibraryPanel.tsx) - `LibraryPanel` (search `library-search`, category filter `library-category-filter`, match count `library-count`, the list `library-list`, the `maker-open` button), the memoised `LibraryRow` (`library-item-<name>`, `library-thumb-<name>` with `data-state` `image` or `placeholder`, `library-tags-<name>`, `place-linked-<name>`, `place-detached-<name>`, `library-edit-<name>` for maker items, `library-meta-<name>`, `library-delete-<name>`), the inline `DetailsEditor` (`library-meta-name`, `library-meta-category`, `library-meta-tags`, `library-meta-save`, `library-meta-cancel`), `LibraryActions` (`library-name`, `library-category`, `library-tags`, `library-save`, `library-update`, `library-linked`), `deleteItemMessage`, `DROP_MAKER_MESSAGE`.
- [libraryOps.ts](../../apps/web/src/objects/library/libraryOps.ts) - `storeLibraryItem` (optional fresh thumbnail, write, then the store), `editLibraryItem`, `removeLibraryItem`.
- [search.ts](../../apps/web/src/objects/library/search.ts) - `parseTags`, `formatTags`, `libraryCategories`, `filterLibrary`.
- [thumbnail.ts](../../apps/web/src/objects/library/thumbnail.ts) - `drawThumbnail` (pure drawing on a 2D context), `renderThumbnail` (OffscreenCanvas to PNG), `withThumbnail`, and the display cache `libraryThumbnailUrl` / `useLibraryThumbnail`.
- [libraryStore.ts](../../apps/web/src/objects/library/libraryStore.ts) - in-memory items.
- [ObjectInspector.tsx](../../apps/web/src/objects/ObjectInspector.tsx) - shows `LibraryActions` for objects and groups.

Web UI:

- [bootstrap.ts](../../apps/web/src/app/bootstrap.ts) - sets the store and calls `syncLinkedItems` on open. [Shell.tsx](../../apps/web/src/app/Shell.tsx), [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - panel toggle and button. [hints.ts](../../apps/web/src/app/hints.ts) - `library-tags`. [styles.css](../../apps/web/src/styles.css) - `.library-*`; the item editor uses the shared form rows ([app-shell.md](app-shell.md)).

## Key flows

1. Save an object: name, category and tags (comma separated) in the inspector -> "Save as library item" -> `makeLibraryItem` -> `storeLibraryItem` (`withThumbnail` -> `putAsset`, then `putLibraryItem`, then `useLibrary.upsert`) -> `commit("Link to library item")` sets `libraryItemId` and `linkMode: linked`.
2. Save a group: the group's inspector shows the same fields and "Save group as one library item" -> `makeGroupLibraryItem` -> `flattenGroup` with each member's position, swivel, mirror and parts and the group's position. Each member's parts are mirrored across x = 0 (when the member is mirrored), turned by its swivel (in quarter turns: a box swaps its x and z sizes, positions turn, and the resize rules swap axes and flip `min` and `max` anchors where an axis is reversed), and moved by the member's offset from the group position (y counts the member's elevation above the group's). The parts are recentred so the origin is the bottom centre of their footprint. Part names get the member's name in front (`Cabinet: Leg front-left`) and split groups get the member's number, so one member's doors never share another's width. The item is stored like any other; the group itself is not linked (a group has no parts to keep in step) and a notice "Saved <name> to the library." appears. A refusal (see Rules) shows its reason in the message banner and stores nothing.
3. Update: "Update library item from this object" (single objects only) -> `makeLibraryItem` with the existing id (the item keeps its `createdAt`) -> `storeLibraryItem` with a fresh thumbnail (the old one is deleted when unused) -> `propagateLibraryItem`: targets linked copies whose part signature differs (the signature drops ids); one commit "Update <name>" rewrites their parts, reusing part ids by index.
4. Place: "Place linked" or "Place detached" -> `placeLibraryItem` (needs at least one room; `roomAt` gives the room under the point, and outside every room the copy gets no `roomId` or `variantId`) -> `newObjectFrom` -> `commit("Place <name>")`. A copy takes the item's name at the moment it is placed.
5. Search: the panel subscribes to `useLibrary.items` once. `filterLibrary(items, query, category)` runs in a `useMemo` over the deferred search text: every word must appear, ignoring case, in the name, the category or a tag; the category filter compares ignoring case; the result is sorted by name with natural number order, then id. No database read happens while typing. A category that no longer exists falls back to All. While a filter is active the panel shows "N of M items" or "No items match."
6. Rename and retag: "Edit details" opens an inline form in the row (Escape or Cancel closes it) -> `editLibraryItem` trims the name (an empty name is refused; Save is disabled), keeps the category when blank and stores the parsed tags -> `putLibraryItem` and `upsert`. No history entry and no commit. Placed copies keep their own object names: a rename only changes what new placements are called and what the panel shows. An item without a thumbnail gets one on this save.
7. Delete: "Delete" asks with `askConfirm(deleteItemMessage(name))` (see [desktop-app.md](desktop-app.md)); Cancel changes nothing. Then `removeLibraryItem` -> `deleteLibraryItem` (row and unused thumbnail in one transaction) -> `useLibrary.remove` -> `detachLibraryCopies` -> one recorded commit "Detach copies of <name>" that deletes `libraryItemId` and sets `linkMode: 'detached'` on every copy (linked or detached) in the open project. Their parts, names and mirror are unchanged. The commit is undoable; undo brings back the link to a missing item, which the next open heals.
8. Open a project: `syncLinkedItems` finds every stale linked copy across all items, and every copy whose item id is not in the library (deleted while this project was closed), and fixes them in one commit, "Sync library items", with `record: false`: stale copies get the item's parts, orphaned copies are detached as in flow 7. It updates the project, derived state and `change` and marks the project unsaved, but writes no history entry or journal row and leaves the cursor and redo branch alone. Autosave then saves the document and the cursor only. `propagateLibraryItem` (a user edit of an item) stays a normal recorded commit.
9. Thumbnails: `renderThumbnail` draws the parts from straight above on a 96 x 96 `OffscreenCanvas` (2D, no WebGL, so it works while the maker owns the only WebGL canvas): each part's footprint as the plan draws it (circle, L polygon or rectangle), lowest top first, in its material's flat colour (`materialColorHex`; grey for photo materials and none), darker the lower it reaches, with a dark outline. It is encoded as PNG and stored with `putAsset`. A row shows it through `useLibraryThumbnail`: every row that asks in the same tick shares one `loadAssets` read (one `bulkGet`), and each asset gets one object URL for the session. While loading, for items without one, and when no object URL can be made (jsdom), the row shows a neutral placeholder.

## Rules and invariants

- Detached copies are never touched by `propagateLibraryItem`; `syncLinkedItems` touches them only to drop the id of a deleted item.
- Opening a project never changes the undo log.
- Library edits (save, rename, retag, delete, thumbnails) write IndexedDB and the library store only; the only project commits are the ones that change objects: placing, linking, detaching, updating linked copies and detaching the copies of a deleted item.
- Mirror is not part of item parts; the signature ignores it. Placed copies take `mirrorX` from the item. A group item bakes its members' mirror into the parts instead.
- Item `dims` come from the part union at save time. The item id is kept on update and on rename.
- Library data is global. Reads are zod-validated. Every write is one transaction.
- A `.roomplan` export carries the items the project's copies name (with their thumbnails, mesh assets and materials). On import an item whose id is free is added, one with the same id and identical content is reused, and one with the same id but different content is added under a fresh id, with the imported copies relinked to it (`planImport`, see [projects-and-persistence.md](projects-and-persistence.md)). Import never changes or deletes a stored item.
- A thumbnail is deleted only when no other library item and no material names its hash; mesh assets are never deleted by the library, because placed copies draw them. Projects are not scanned: their only asset references are mesh parts, which name GLBs, never a PNG.
- Group items: one level of grouping only (groups never nest, see [objects.md](objects.md)). The bake is exact or refused. It is refused, with a message naming the member, when a member leans (tilt or pivot not 0), when its swivel is not a whole number of quarter turns, or when a member that is turned or mirrored has a part that is not a box or cylinder (a wedge, L-shape or imported or maker mesh cannot be turned or reflected exactly in a part template) or a part with a rotation of its own. Members that are neither turned nor mirrored are copied as they are, any part kind included.
- The panel's rows take the item only and are memoised; the list scrolls inside the panel (at most 360 px), and rows out of view skip layout and paint (`content-visibility: auto`), so 100+ items stay cheap.

## Tests

- [actions.test.ts](../../apps/web/src/objects/actions.test.ts) - "library items": linked copy follows the item; a mirrored linked copy stays mirrored after reopen and update; copies of an item missing on open are detached without a history entry; `detachLibraryCopies` detaches every copy in one undoable commit; "a group saved as one item": the placed copy covers exactly the group's world box (a mirrored member and a turned member) and its size equals the item dims; a leaning member is refused. "syncing on open": cursor and redo kept, two stale items in one commit; "objects outside every room": a library item placed outside has no room.
- [flattenGroup.test.ts](../../packages/geometry/src/flattenGroup.test.ts) - flattened parts' world bounds, per part and in total, match the members' world bounds, worked out independently, for every quarter turn with and without mirror; recentring; resize rules and split groups; refusals (lean, 45 degrees, wedge, L-shape, mesh, rotated part, empty group).
- [library.test.ts](../../apps/web/src/persistence/library.test.ts) - delete removes the row and an unused thumbnail in one transaction; a thumbnail shared with another item or named by a material is kept; an unknown id; an update drops the replaced thumbnail; tags round trip; a project whose item was deleted while closed opens with its copy detached and saves without history rows.
- [persistence.test.ts](../../apps/web/src/persistence/persistence.test.ts) - library rows.
- [roomplan.test.ts](../../apps/web/src/persistence/roomplan.test.ts) - the project's items and their thumbnails travel in a `.roomplan` and come back equal; a changed item is imported as a copy and the copies are relinked. [roomplan.spec.ts](../../e2e/roomplan.spec.ts) - an item with a thumbnail shows its image after import into a fresh browser.
- [libraryStore.test.ts](../../apps/web/src/objects/library/libraryStore.test.ts) - set, upsert in place (other items keep identity), remove.
- [search.test.ts](../../apps/web/src/objects/library/search.test.ts) - `parseTags`, natural name order, matching name, category and tags ignoring case, every word, category filter.
- [thumbnail.test.ts](../../apps/web/src/objects/library/thumbnail.test.ts) - drawing order, fit and shading; no OffscreenCanvas gives no thumbnail (and drops a stale one); a PNG is stored as an asset; one batched read and one URL per asset; a missing asset.
- [LibraryPanel.test.tsx](../../apps/web/src/objects/library/LibraryPanel.test.tsx) - the open and edit buttons for the 3D maker; the confirmation before an update drops the maker source; search, category filter, tag chips, the placeholder thumbnail, rename and Cancel (no history entry), an empty name, delete Cancel and delete with detach, 150 rows; saving with tags; saving a group and a refused group.
- [linked-library.spec.ts](../../e2e/linked-library.spec.ts) - a linked copy updates in two projects; mirror survives reload and update.
- [library-polish.spec.ts](../../e2e/library-polish.spec.ts) - save with tags (the thumbnail is drawn), search by tag and a miss, rename (the copy keeps its name), place linked in two projects, delete detaches the open project's copies at once and the other project's copy when it opens; a group with a turned member saved and placed is one object of the group's size.
- [maker.spec.ts](../../e2e/maker.spec.ts) - a maker item is placed linked and follows an edit.

## Known gaps and decisions

- "Update library item from this object" drops `maker` (see [maker.md](maker.md)): the item keeps its parts but can no longer be edited in the maker. The button asks for confirmation first when the item has a `maker` source.
- Rename does not rename placed copies, linked or not: a copy's name is the user's (they may have renamed it), and the signature that links copies covers parts only.
- Deleting an item cannot be undone from the library: the row is gone. Undoing the "Detach copies" commit brings back the copies' link to the missing item until the next open detaches them again.
- A group item is a snapshot: the group stays a group and is not linked, and "Update library item" is not offered on a group. Members that lean, turn by other angles, or are turned or mirrored with wedge, L-shape or mesh parts are refused rather than approximated, because part templates hold no mirror and `partBox` ignores part rotation.
- Thumbnails are top-down footprints, not renders of the 3D model; a maker or imported item shows its bounding rectangle. Where `OffscreenCanvas` is missing no thumbnail is made and the placeholder shows.
- The display cache keeps each thumbnail's object URL for the session; a deleted thumbnail's URL is not revoked.
- Category is free text; the filter lists the categories in use. `dims` is stored but unused by the panel.
- Only items placed in the project are exported; there is no export of the whole library on its own.
- A GLB library item placed in another project loads its bytes from IndexedDB on first render (see [glb-import.md](glb-import.md)); if the asset row is missing the part stays empty and an error is logged until the asset exists.
- Placement is always at a point inside the first room (its centre when that is inside), not at a click.
- Because the open-time sync is not recorded, an older undo entry can bring back stale part data for a linked copy until the next open re-syncs it.
- The list is not windowed; it relies on its own scroll and `content-visibility`. Very large libraries (thousands of items) would want windowing like the Items panel.
