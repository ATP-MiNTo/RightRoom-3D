# Items panel

Status: Built. PRD: [Objects](../PRD.md#objects). Related: [app-shell.md](app-shell.md), [objects.md](objects.md), [viewport-3d.md](viewport-3d.md), [plan-view.md](plan-view.md), [layout.md](layout.md).

## Purpose

The Properties module has two tabs: Properties (the editor for the selection, as before) and Items. Items lists every object of the rooms' active designs (and every object outside a room) as a row, hidden ones included; objects of a room's other designs are left out, as in the plan and 3D view (see [rooms.md](rooms.md)), so an object can be found and selected without hunting for it in either view. Groups are expandable rows that list their members. The selection is the shared UI selection: choosing rows selects the same objects on the plan and in 3D, and the Properties tab then shows them (one object, or the multi-object panel). Once items are selected, they are moved in the 3D view (see [viewport-3d.md](viewport-3d.md)) or on the plan.

The Library panel, when open, stays above the tabs. Its item list scrolls on its own (at most 360 px), so a long library never pushes the tabs out of view; its search and filter are its own (see [library.md](library.md)). The PRD has no object list; this is an addition.

## Data model

- `propsTab` (`'properties' | 'items'`, default `'properties'`) in [uiStore.ts](../../apps/web/src/store/uiStore.ts). UI only, never saved: a reload starts on Properties.
- `selectMany(kind, ids)` in the same store replaces the selection with all ids in one update (a range of rows is one change, not one per row). It disarms an armed 3D object like `select` does.
- Nothing else is stored. Expanded groups, the anchor of a range and the focused row are state of the panel.

## Code map

- [ItemsPanel.tsx](../../apps/web/src/objects/ItemsPanel.tsx) - `ItemsPanel`, the memoised `Row`, and the pure `buildItemRows(objects, rooms, expanded)` that returns the flattened rows in display order. `ITEM_ROW_HEIGHT` and `WINDOW_THRESHOLD` (200 rows).
- [PropsModule.tsx](../../apps/web/src/app/PropsModule.tsx) - the tab list and the two tab panels; the Library panel above them.
- [MessageBanner.tsx](../../apps/web/src/app/MessageBanner.tsx) - the message banner, shared by `PropertiesPanel` and `ItemsPanel`, so a refused action is visible on either tab.
- [Shell.tsx](../../apps/web/src/app/Shell.tsx) - renders `PropsModule` as the body of the Properties module.
- [styles.css](../../apps/web/src/styles.css) - `.props-tabs`, `.item-*`; sizes and colours follow UI rules in [app-shell.md](app-shell.md).

## Key flows

1. Tabs: `PropsModule` renders `role="tablist"` with two `role="tab"` buttons. A click calls `setPropsTab`. Arrow Left and Right (wrapping), Home and End move to a tab, activate it and focus it; only the active tab is in the Tab order. Both `role="tabpanel"` elements exist, the inactive one `hidden` and empty, so only the active panel is mounted.
2. Rows: `ItemsPanel` subscribes to `project.objects` and `project.rooms` and builds the rows with `buildItemRows`. One row per top-level object (not in a group), sorted by name with natural number order (`Shelf 2` before `Shelf 10`), then id. An expanded group is followed by its members, also by name, one level deeper. A row shows name, kind (Furniture, Column, Beam, Platform or Group), the room's name (blank outside every room), and "hidden" and "locked" flags.
3. Click: a plain click calls `select('object', [id])` and records the anchor. It selects exactly that object, a group member included, with none of the plan's jump to the group. Ctrl or Cmd calls `toggleSelect('object', id)` and keeps the anchor. Shift selects the range over the visible flattened order between the anchor and the row with `selectMany`; with no anchor (or one that is no longer listed) it acts as a plain click.
4. Groups: the toggle button (`aria-expanded`) or Right and Left arrow keys expand and collapse a group. Expanding changes nothing in the selection.
5. Keyboard: the list is a `role="tree"` with `aria-multiselectable`; rows are `treeitem`s with `aria-level`, `aria-selected` and `aria-expanded` for groups. One row at a time takes Tab (the last focused, else the first selected, else the first). Up, Down, Home and End move focus; Right and Left open a group, or move to a member's group; Enter and Space act as a click, with the modifiers held.
6. Windowing: above 200 rows the list is 320 px tall and scrolls; rows are a fixed 28 px and only the rows in view plus six on each side are drawn, between two spacers. Keyboard focus scrolls the target row into the window first.

## Rules and invariants

- The panel never writes the project; it only changes the UI selection.
- The parent makes the single subscription to the selection and passes each row a boolean `selected`; rows take plain values only, so a row re-renders only when its own data, selected state or tab stop changes.
- A hidden or locked object is listed and selectable like any other.
- The range runs over the rows visible now, including members of expanded groups and excluding members of collapsed ones.
- The active tab is not persisted.

## Tests

- [ItemsPanel.test.tsx](../../apps/web/src/objects/ItemsPanel.test.tsx) - row order and content, click, Ctrl and Cmd, Shift ranges and the anchor (one update), group expand and member selection, the arrow keys, windowing above 200 rows.
- [PropsModule.test.tsx](../../apps/web/src/app/PropsModule.test.tsx) - tab roles and ids, the default, click, roving tab stop, arrow, Home and End keys, the library above the tabs.
- [items-tab.spec.ts](../../e2e/items-tab.spec.ts) - select two items in the tab and check both in `getUi`; the multi-object panel; a Shift range.

## Known gaps and decisions

- No search, filter or sort control; the order is by name only. (The Library panel has its own search over library items, not over the project's objects.)
- No rename, hide, lock or delete from a row; those stay in the object panel.
- Rows do not show a thumbnail or the object's size.
- The Ctrl-click of a row inside an expanded group can mix a group and its own members in one selection; the plan never does that.
- Expanded groups reset when the Items tab is closed and reopened.
