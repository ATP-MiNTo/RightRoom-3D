# Layout

Status: Built. PRD: [Non-functional requirements](../PRD.md#non-functional-requirements). Related: [app-shell.md](app-shell.md), [plan-view.md](plan-view.md), [viewport-3d.md](viewport-3d.md).

## Purpose

This doc owns how the main area is divided into windows and how the user changes it. There are four layout modes, chosen from the Layout select in the toolbar (`data-testid="layout-mode"`). The mode, the arrangement and all sizes are stored per device in `localStorage` and are not part of the project, its history or any export. The PRD does not mention resizable or switchable layouts.

Three modules fill the area: `plan` (Floor plan), `view3d` (3D view) and `props` (Properties, together with the Library panel when it is open). Each has a title bar (`ModuleHeader`) with its name and the controls that apply in the current mode.

1. Default. Three slots: Left, Top right and Bottom right. Any arrangement of the three modules is allowed; the default is plan, 3D view, Properties. Every title bar has a native "Move to…" select that lists the other slots by name; picking one swaps the two modules. Two draggable dividers keep working whatever is in the slots: the vertical one sets the width of the right column (`--side-w`) and the horizontal one the height of the top right slot (`--vp-h`). The Properties title bar has a pop-out button that switches to Split.
2. Full screen. One view (plan or 3D) fills the work area. Its title bar has a switch that shows the other view instead. Choosing Full screen from the select shows the 3D view. The maximise button, or a double-click on a view's title bar, makes that view full screen from any mode; doing it again on the full-screen view returns to the mode you were in before. Escape also returns, but only when it had nothing else to do: no tool operation was cancelled and the selection was already empty. Properties floats.
3. Split. The plan on the left and the 3D view on the right, with a swap button (on the left view's title bar) that exchanges them and a vertical divider (`--split-w`, the left width) between them. Properties floats.
4. Overlay. One view fills the work area and the other is a small window (320 x 220 px, at most the area minus the gaps). Dragging its title bar moves it; on release it snaps to the nearest corner of the work area that does not overlap Properties, 12 px from the edges. If every corner overlaps it takes the nearest corner anyway. When Properties is moved, resized or the window resizes onto the small window, the small window moves to the nearest free corner. A swap button on the small window exchanges the big and small views. Properties floats.

Floating Properties (Full screen, Split and Overlay) is a window over the work area. By default it is at the top right, 12 px from the edges, 340 px wide and `min(area height - 24, 560)` px tall. Its title bar drags it anywhere in the area, a corner handle (`props-resize`) resizes it (minimum 260 x 200), and a dock button returns to Default. The rectangle is kept fully inside the area, so its title bar is always reachable.

Dragging shows the new position or size live and stores it once, on release. In Default, double-clicking a divider resets that size, and a focused divider moves with the arrow keys (16 px, 64 px with Shift), Home and End. In Default the plan column keeps at least 320 px, the right column at least 320 px, the top right slot at least 200 px and the bottom right slot at least 200 px. In Split the two views keep at least 320 px each. When the window shrinks, stored sizes and the Properties rectangle are clamped to fit without being overwritten.

Entering a mode from the select or a button always picks the same starting views: Full screen shows the 3D view, Split puts the plan on the left, Overlay makes the plan the big view. Maximising a view while in another mode records that mode as the one to return to. The big, left or full-screen view (`primary`) is not restored on return, so it stays whatever it was last.

## Data model

- `Layout` in [layout.ts](../../apps/web/src/app/layout.ts):
  - `sideW`, `viewportH`, `splitW`: px, each a number or `null` (`null` keeps the stylesheet default).
  - `mode`: `'default' | 'fullscreen' | 'split' | 'overlay'`.
  - `slots`: `Record<'left' | 'topRight' | 'bottomRight', 'plan' | 'view3d' | 'props'>`, always a permutation.
  - `primary`: `'plan' | 'view3d'`, the big view in Full screen and Overlay and the left view in Split.
  - `prevMode`: the mode Full screen returns to.
  - `propsRect`: `{x, y, w, h}` in work-area px, or `null` for the default position.
  - `miniCorner`: `'tl' | 'tr' | 'bl' | 'br'`, where the Overlay small window sits.
  - `DEFAULT_LAYOUT` and the constants `PLAN_MIN`, `SIDE_MIN`, `VIEWPORT_MIN`, `PANEL_MIN`, `DIVIDER_SIZE`, `EDGE_GAP` (12), `PROPS_MIN_W` and `PROPS_MIN_H`, `MINI_W` and `MINI_H`.
- `localStorage` key `rp.layout` holds the JSON of a `Layout`. `loadLayout` validates every field on its own and falls back field by field: sizes must be positive finite numbers (rounded), `mode`, `prevMode`, `primary` and `miniCorner` must be known values, `propsRect` needs finite `x` and `y` and positive `w` and `h`, and `slots` that are not a permutation reset to the default arrangement. The old `{sideW, viewportH}` shape loads with every new field at its default. Corrupt JSON, wrong types or blocked storage give `DEFAULT_LAYOUT`. `saveLayout` swallows write errors. Storage is reached only through `readLocal` and `writeLocal` in [localPrefs.ts](../../apps/web/src/persistence/localPrefs.ts).
- `useLayoutStore` in [layoutStore.ts](../../apps/web/src/app/layoutStore.ts): the layout plus `setSideW`, `setViewportH`, `setSplitW`, `setMode`, `moveModule`, `toggleFullScreen`, `leaveFullScreen`, `swapViews`, `popOutProps`, `dockProps`, `setPropsRect` and `setMiniCorner`. Each updates state and saves. Components read it with per-field selectors.
- Pure functions in layout.ts, all unit-tested: `swapSlots`, `enterMode`, `toggleFullScreen`, `leaveFullScreen`, `popOutProps`, `dockProps`, `moduleRole`, `clampSideW`, `clampViewportH`, `clampSplitW`, `clampRect`, `resizeRect`, `defaultPropsRect`, `effectivePropsRect`, `miniSize`, `cornerRect`, `snapMiniCorner` and `nearestFreeCorner`.
- Measured sizes (`Measured {mainW, sideW, sideH, viewportH, splitW}`) are local state in `PaneGrid`, read back from the DOM. They give each divider its `value` and `max`.
- Each module element carries `data-module`, `data-slot` (always its slot in the arrangement), `data-role` (`docked`, `main`, `mini`, `hidden` or `floating`), `data-pane` (`left` or `right`, Split only) and `data-corner` (the small window only). `main` carries `data-layout-mode`.
- CSS custom properties: `--side-w`, `--vp-h` and `--split-w` on `main`; `--props-x`, `--props-y`, `--props-w` and `--props-h` on the Properties window. When unset, the stylesheet defaults apply.

## Code map

Web UI:

- [layout.ts](../../apps/web/src/app/layout.ts) - types, constants, the pure functions above, `loadLayout`, `saveLayout`.
- [layoutStore.ts](../../apps/web/src/app/layoutStore.ts) - `useLayoutStore`.
- [ModuleFrame.tsx](../../apps/web/src/app/ModuleFrame.tsx) - `ModuleFrame` (the window element and its data attributes, title bar drags for the floating windows, the Properties resize handle), `ModuleHeader` (name and controls), `setPropsVars`.
- [windowDrag.ts](../../apps/web/src/app/windowDrag.ts) - `beginDrag`: pointer capture, one live update per animation frame, one commit on release, a body class for the cursor.
- [Splitter.tsx](../../apps/web/src/app/Splitter.tsx) - `Splitter`: pointer drag with capture, keyboard steps, reset on double-click, `role="separator"` with `aria-valuenow`, `aria-valuemin` and `aria-valuemax`.
- [PaneGrid.tsx](../../apps/web/src/app/PaneGrid.tsx) - `PaneGrid`: the `main` element, the three dividers, `sync` (applies clamped sizes, writes the Properties rectangle, moves the small window off Properties, measures the result) and a `ResizeObserver` on `main`. It takes the three `ModuleFrame`s as `children` made by `Shell`.
- [Shell.tsx](../../apps/web/src/app/Shell.tsx) - creates the three `ModuleFrame`s and renders `PaneGrid`.
- [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - the Layout select.
- [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) - Escape leaves Full screen when `cancelAllTools` and `stepBack` both report nothing to do; `handleKey` returns early for a `role="separator"` target only when the key is an arrow, Home or End, so those keys do not nudge the selected object; every other key reaches the shortcuts. `isTyping` treats SELECT as typing.
- [Viewport.tsx](../../apps/web/src/viewport3d/Viewport.tsx) - `LayoutRedraw` asks the on-demand canvas for a frame after a layout change.
- [PlanView.tsx](../../apps/web/src/plan2d/PlanView.tsx) - ignores a 0 x 0 size.
- [styles.css](../../apps/web/src/styles.css) - the `main` grids per `data-layout-mode`, `.module` and its roles, `.module-header`, `.props-resize`, `.splitter*`, and the `moving`, `resizing-corner`, `resizing-col` and `resizing-row` body classes.

## Key flows

1. Load: `useLayoutStore` is created with `loadLayout()`. `PaneGrid` runs `sync` in a layout effect, so stored sizes are applied before the first paint. `sync` which clamps the stored sizes to the measured `main` box, sets the CSS properties, writes the effective Properties rectangle, and stores what the grid produced in `measured`.
2. One fixed tree: `Shell` always creates the plan, the 3D view and Properties as three `section.module` children of `main`, in that order, followed by the dividers (`PaneGrid`). A mode or arrangement change only changes data attributes and CSS (grid areas for docked and main windows, absolute positioning for floating and small ones). The plan and the 3D view are never remounted, so the WebGL context, the camera, the geometry worker and the active tool survive every change, and there is only ever one `PlanView`.
3. Hidden view: in Full screen the other view keeps its grid cell, stacked under the visible one with `visibility: hidden` and no pointer events. It is never `display: none`, so it keeps its size.
4. Choose a mode: the Layout select calls `setMode` (`enterMode`). The maximise button and title bar double-click call `toggleFullScreen(view)`, the Full screen switch calls it with the other view, Escape calls `leaveFullScreen`, the pop-out and dock buttons call `popOutProps` and `dockProps`, the swap button calls `swapViews`, and the Move to select calls `moveModule` (`swapSlots`).
5. Divider drag: pointer-down on a `Splitter` captures the pointer and adds a `resizing-col` or `resizing-row` class to `body`. Each pointer move computes a clamped size and, at most once per animation frame, calls `onLive`, which only sets the CSS property in `PaneGrid`. On release `finish` calls `onCommit` if the size changed, which stores and saves it. When the drag does not commit (pointer cancel, lost pointer capture, or a release at the start size), `finish` calls `onLive` with the start size and restores `aria-valuenow`, so the pane returns to where it began. Keyboard steps commit directly, unless the clamped value equals the current one (a key at a limit stores nothing). Double-click resets to `null`.
6. Window drag: pressing a floating Properties or small-window title bar (not a button or select) starts `beginDrag`. Properties follows the pointer by writing `--props-*` live, clamped by `clampRect`, and `setPropsRect` runs once on release. The small window follows by inline `left` and `top`; on release `snapMiniCorner` picks the corner from the window's centre and the effective Properties rectangle, the inline styles are removed and `setMiniCorner` runs. A cancelled pointer restores the start position.
7. Resize Properties: the corner handle runs `beginDrag` with `resizeRect` (the top left stays put, minimum 260 x 200, inside the area) and stores once on release.
8. Small window avoidance: `sync` runs after every change to the mode, the arrangement, `propsRect`, `miniCorner` or a sizes change, and on every window resize. In Overlay it calls `nearestFreeCorner`, which keeps a free corner and otherwise moves to the nearest free one.
9. Window resize: the `ResizeObserver` on `main` calls `sync`, which re-clamps sizes and the Properties rectangle. Stored values are kept, so enlarging the window restores them.
10. Escape: `handleKey` calls `cancelAllTools()` (true when a tool had work in progress) and `stepBack()` (false when nothing was selected). If both report nothing, it calls `leaveFullScreen`, which does nothing outside Full screen.
11. Redraw: the 3D canvas renders on demand, so `LayoutRedraw` calls `invalidate()` whenever the mode, `primary` or `slots` change.

## Rules and invariants

- The layout is UI state. It never goes through `commit`, the history, the project or its persistence.
- The plan and the 3D view must never unmount because of a layout change. Keep the three `ModuleFrame`s as fixed children of `main` and change only attributes and CSS. Do not wrap them in a component whose type depends on the mode, and do not move them between parents.
- Never hide a view with `display: none` (it would give `PlanView` a 0 x 0 size); use `visibility: hidden`. `PlanView` also ignores a 0 x 0 size.
- `slots` is always a permutation of the three modules. `swapSlots` and `loadLayout` keep it so.
- Drags write only CSS while moving and the store once on release, as the other drags do.
- A stored size or rectangle is always clamped when applied, never overwritten by the clamp. If the window is too small for both minimums, the right column and the top right slot minimums win over the plan and the bottom right slot (`clampSideW` and `clampViewportH` never go below their own pane's minimum). `null` means the stylesheet default; do not store a computed default.
- Floating windows are direct children of `main` (not in a scrolling container) and use `z-index: 20`. Splitters use 10 and `.dialog` uses 30.
- Dividers are focusable separators with an accessible label and range. Only their movement keys (arrows, Home, End) are kept from the global shortcuts; Ctrl+Z, Delete, tool and helper keys work while a divider has focus, and Escape on a focused divider clears the selection and cancels the tool. Header controls are ordinary buttons and a native select, which the shortcuts ignore or do not act on for Enter and Space. The double-click target is the title bar, not its controls.
- A window resize or a layout change re-renders only `PaneGrid` and its splitters. The module windows are elements created by `Shell` and passed in as `children`, so they keep their identity. Keep per-field selectors on `useLayoutStore` and do not move the measured state back into `Shell`.
- `Splitter` removes its pending frame and the `resizing-col` and `resizing-row` body classes on unmount and when pointer capture is lost, so the cursor class cannot stick.
- Test ids are stable: `plan`, `plan-wrap`, `viewport3d`, `panel`, `properties`, `splitter-plan`, `splitter-viewport`, `splitter-split`, `layout-mode`, `module-<id>`, `header-<id>`, `move-<id>`, `maximise-<id>`, `show-other`, `swap-views`, `popout-props`, `dock-props` and `props-resize`. `splitter-plan` and `splitter-viewport` are shown in Default only and `splitter-split` in Split only.

## Tests

- [layout.test.ts](../../apps/web/src/app/layout.test.ts) - clamping, `swapSlots` permutations, mode transitions (`enterMode`, `toggleFullScreen`, pop-out and dock), module roles, `clampRect` and `resizeRect`, corner snapping (nearest, avoids Properties, 12 px gap, all blocked), `loadLayout` fallbacks (old shape, garbage, non-permutation slots, field by field, throwing storage) and `saveLayout` errors.
- [Shell.test.tsx](../../apps/web/src/app/Shell.test.tsx) - with the plan and 3D view mocked: the Move to select, maximise and title bar double-click, the Full screen switch, Escape rules, pop-out and dock, the swap button, the Layout select, and a count showing the plan and 3D view mount once across every mode and arrangement change.
- [Splitter.test.tsx](../../apps/web/src/app/Splitter.test.tsx) - ARIA, pointer drag (live then commit once, clamp, cancel and drag-out-and-back restore the start size, lost pointer capture, unmount cleanup, no-op click), keyboard (including no commit at a limit), reset, and the shortcuts guard: arrows are kept from the shortcuts on a separator, other keys reach them.
- [PaneGrid.test.tsx](../../apps/web/src/app/PaneGrid.test.tsx) - window resizes update the splitters without re-rendering the plan.
- [layout-resize.spec.ts](../../e2e/layout-resize.spec.ts) - dragging both dividers in Default, persistence across reload, double-click reset, keyboard resize.
- [layout-modes.spec.ts](../../e2e/layout-modes.spec.ts) - Move to, title bar double-click, Escape, each mode's geometry, the canvas element surviving every mode change, drawing a wall in Full screen, dragging, resizing, persisting and docking Properties, Overlay snapping and avoidance, and pop-out.

## Known gaps and decisions

- Entering Overlay with Properties at its default position moves the small window to a free corner at once, so it does not start at the bottom right on a short window.
- Returning from Full screen restores the mode but not which view was big or left (`primary`).
- No collapse or hide for a window, no separate arrangement per project, and no touch-specific layout.
- The layout is not responsive: below 1024 px wide only the note from [app-shell.md](app-shell.md) appears. The modes still work and simply have less room.
- The layout is stored in `localStorage`, so it is lost with site data and is not shared between devices.
