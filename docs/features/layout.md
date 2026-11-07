# Layout

Status: Partial. PRD: [Non-functional requirements](../PRD.md#non-functional-requirements). Related: [app-shell.md](app-shell.md), [plan-view.md](plan-view.md), [viewport-3d.md](viewport-3d.md).

## Purpose

This doc owns how the main area is divided into panes and how the user changes it. Later layout modes (Default, Full screen, Split, Overlay) extend this doc rather than adding a new one.

Today there is one layout with two draggable dividers:

- A vertical divider between the plan (left) and the side column (right) changes the width of the side column.
- A horizontal divider inside the side column, between the 3D view (top) and the panel area (bottom: Library and Properties), changes the height of the 3D view.

Dragging shows the new size live. The size is stored once, on release. Double-clicking a divider returns that pane to its default size. A focused divider moves with the arrow keys (16 px, 64 px with Shift), and Home and End jump to the minimum and maximum. The plan keeps at least 320 px, the side column at least 320 px, the 3D view at least 200 px and the panel area at least 200 px. When the window shrinks, stored sizes are clamped to fit without being overwritten.

Sizes are stored per device in `localStorage`, through the shared preference helper. They are not part of the project, its history or any export. The PRD does not mention resizable panes, and there are no other layout modes yet.

## Data model

- `Layout {sideW, viewportH}` in px, each a number or `null` (`null` keeps the stylesheet default), `DEFAULT_LAYOUT`, and the constants `PLAN_MIN`, `SIDE_MIN`, `VIEWPORT_MIN`, `PANEL_MIN`, `DIVIDER_SIZE` in [layout.ts](../../apps/web/src/app/layout.ts).
- `localStorage` key `rp.layout` holds the JSON of a `Layout`. Storage is reached only through `readLocal` and `writeLocal` in [localPrefs.ts](../../apps/web/src/persistence/localPrefs.ts). `loadLayout` accepts only positive finite numbers, rounds them, and falls back to the default on corrupt JSON, wrong types or blocked storage. `saveLayout` ignores a failed write.
- `useLayoutStore` in [layoutStore.ts](../../apps/web/src/app/layoutStore.ts): the two sizes plus `setSideW` and `setViewportH`. Each setter updates state and saves; `null` resets that pane.
- Measured sizes (`Measured {mainW, sideW, sideH, viewportH}`) are local state in `PaneGrid`, read back from the DOM. They give each divider its `value` and `max`.
- CSS custom properties `--side-w` (on `main`) and `--vp-h` (on `.side`) carry the sizes into the grid. When unset, the stylesheet defaults apply.

## Code map

Web UI:

- [layout.ts](../../apps/web/src/app/layout.ts) - constants, `clampSideW`, `clampViewportH`, `loadLayout`, `saveLayout`.
- [layoutStore.ts](../../apps/web/src/app/layoutStore.ts) - `useLayoutStore`.
- [Splitter.tsx](../../apps/web/src/app/Splitter.tsx) - `Splitter`: pointer drag with capture, keyboard steps, reset on double-click, `role="separator"` with `aria-valuenow`, `aria-valuemin` and `aria-valuemax`.
- [PaneGrid.tsx](../../apps/web/src/app/PaneGrid.tsx) - `PaneGrid`: the `main` grid, both dividers, `sync` (applies clamped sizes and measures the result), a `ResizeObserver` on `main`, `setSize`. It takes the plan, the 3D view and the panel area as `ReactNode` props made by `Shell`.
- [Shell.tsx](../../apps/web/src/app/Shell.tsx) - creates the three pane elements and renders `PaneGrid`.
- [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) - `handleKey` returns early for a `role="separator"` target only when the key is an arrow, Home or End, so those keys do not nudge the selected object. Every other key reaches the shortcuts.
- [styles.css](../../apps/web/src/styles.css) - `main` and `.side` grids using `--side-w` and `--vp-h`; `.splitter`, `.splitter-vertical`, `.splitter-horizontal`, and `body.resizing-col` and `body.resizing-row`.

## Key flows

1. Load: `useLayoutStore` is created with `loadLayout()`. `PaneGrid` runs `sync` in a layout effect, so stored sizes are applied before the first paint. `sync` clamps the stored sizes to the measured `main` width and side column height, sets `--side-w` and `--vp-h`, and stores what the grid produced in `measured`.
2. Drag: pointer-down on a `Splitter` captures the pointer and adds a `resizing-col` or `resizing-row` class to `body`. Each pointer move computes a clamped size and, at most once per animation frame, calls `onLive`, which only sets the CSS property in `PaneGrid`. The store is not touched.
3. Release: `finish` calls `onCommit` if the size changed, which calls `setSideW` or `setViewportH` (store update and `saveLayout`). `sync` then re-reads the sizes. When the drag does not commit (pointer cancel, lost pointer capture, or a release at the start size), `finish` cancels the pending frame, calls `onLive` with the start size and restores `aria-valuenow`, so the pane returns to where it began.
4. Keyboard: arrow, Home or End calls `onCommit` directly with the clamped value, unless that value equals the current one (a key at a limit stores nothing). The vertical divider's pane is after it, so `reverse` flips the direction.
5. Reset: double-click calls `onReset`, which sets that size to `null`; `sync` removes the CSS property.
6. Window resize: the `ResizeObserver` on `main` calls `sync`, which re-clamps. Only `PaneGrid` and its splitters re-render. The stored value is kept, so enlarging the window restores it.

## Rules and invariants

- Pane sizes are UI state. They never go through `commit`, the history, the project or its persistence.
- Drags write only CSS while moving and the store once on release, as the other drags do.
- A stored size is always clamped when applied. If the window is too small for both minimums, the side column and the 3D view minimums win over the plan and the panel area (`clampSideW` and `clampViewportH` never go below their own pane's minimum).
- `null` means the stylesheet default. Do not store a computed default.
- Dividers are focusable separators with an accessible label and range. Only their movement keys (arrows, Home, End) are kept from the global shortcuts; Ctrl+Z, Delete, tool and helper keys work while a divider has focus, and Escape on a focused divider clears the selection and cancels the tool.
- A window resize re-renders only `PaneGrid` and its splitters. The panes are elements created by `Shell` and passed in as props, so they keep their identity. Keep per-field selectors on `useLayoutStore` and do not move the measured state back into `Shell`.
- `Splitter` removes its pending frame and the `resizing-col` and `resizing-row` body classes on unmount and when pointer capture is lost, so the cursor class cannot stick.
- A new layout mode should keep its sizes in `Layout` and `useLayoutStore`, apply them through CSS properties in `PaneGrid`, and reuse `Splitter`.

## Tests

- [layout.test.ts](../../apps/web/src/app/layout.test.ts) - clamping, `loadLayout` fallbacks, `saveLayout` errors.
- [Splitter.test.tsx](../../apps/web/src/app/Splitter.test.tsx) - ARIA, pointer drag (live then commit once, clamp, cancel and drag-out-and-back restore the start size, lost pointer capture, unmount cleanup, no-op click), keyboard (including no commit at a limit), reset, and the shortcuts guard: arrows are kept from the shortcuts on a separator, other keys reach them.
- [PaneGrid.test.tsx](../../apps/web/src/app/PaneGrid.test.tsx) - window resizes update the splitters without re-rendering the plan.
- [layout-resize.spec.ts](../../e2e/layout-resize.spec.ts) - dragging both dividers (the canvas element is measured, not its wrapper), persistence across reload, stored width applied when `main` first appears, double-click reset, keyboard resize, helper shortcut working with a divider focused. It uses the `splitter-plan`, `splitter-viewport` and `panel` test ids.

## Known gaps and decisions

- Only the Default layout exists. Full screen, Split and Overlay modes are not built; they will extend this doc.
- No collapse or hide for a pane, and no separate sizes per project.
- The layout is not responsive: below 1024 px wide only the note from [app-shell.md](app-shell.md) appears.
- Sizes are stored in `localStorage`, so they are lost with site data and are not shared between devices.
