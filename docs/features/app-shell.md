# App shell

Status: Built. PRD: [Non-functional requirements](../PRD.md#non-functional-requirements). Related: [maker.md](maker.md), [materials.md](materials.md), [app-theme.md](app-theme.md), [property-hints.md](property-hints.md), [layout.md](layout.md), [plan-view.md](plan-view.md), [objects.md](objects.md), [object-snapping.md](object-snapping.md), [projects-and-persistence.md](projects-and-persistence.md), [history.md](history.md).

## Purpose

A single page. The window layout (four modes, module title bars, floating Properties, draggable dividers and their stored sizes) is described in [layout.md](layout.md). It is not responsive.

- Toolbar (top): project name (opens the Projects dialog), Undo, the History menu (a clock button, see [history.md](history.md)), Redo, tool buttons, opening type (while the Door/window tool is active), section height (while the Ceiling tool is active), grid step, the Lengths select (Room face or Centre line, with a hint; see [units-and-length-input.md](units-and-length-input.md)), add-preset buttons, the Add lamp group (seven kinds), Import GLB, Library, Materials (opens the Materials dialog, see [materials.md](materials.md)), a Snap menu (six helper checkboxes and a grid-step select, shown on hover, focus or click; the button reads "Snap (n/6)" for the helpers that are on), the rotation step, the Layout select, the Lighting group (the Quality select 1 to 5 and the Site menu: city, latitude, longitude and north angle) and the Theme buttons (Light, Auto, Dark; see [app-theme.md](app-theme.md)).
- Work area (`main`): three module windows, each with a title bar: the plan, the 3D view, and Properties (the Library panel when open, then two tabs: Properties, the selection editor and message banner, and Items, the list of all objects; see [items-panel.md](items-panel.md)). In the Default layout the plan is on the left and the 3D view is above Properties on the right, in any arrangement; the other modes and the floating Properties are in [layout.md](layout.md).
- Most property labels, and the toolbar's grid, rotation and helper controls, carry a circled "i" hint; see [property-hints.md](property-hints.md).
- While the 3D maker is open (see [maker.md](maker.md)) the work area shows the maker instead of the three windows and the design toolbar is hidden (the maker has its own); the footer stays. `useAppView` in [appViewStore.ts](../../apps/web/src/app/appViewStore.ts) holds the view and is not persisted.
- Footer: save status and a hint line that lists the plan tool keys and the Alt rule.
- Shortcuts are global except while typing in an input.

Narrow screens: below 1024 px wide a note appears ("Room Planner needs a window at least 1024 px wide for drawing and editing"), but nothing is hidden or disabled. The PRD and TECH_SPEC want wall drawing and part editing to be desktop-only; that is not enforced.

Over the 3D pane (`ViewportModule` in `Shell.tsx`) `SkyControls` adds the time slider, date input and mood switch; see [environment-lighting.md](environment-lighting.md).

Not built: a settings UI (storage, converter), export and import, a help screen, and a shortcut list.

## Data model

- `UiState {tool, selection (kinds now include `light`), quality, previewDateTime, armedObject, propsTab, helpers, lengthMode, planGrid, rotationStep, openingKind, ceilingHeight, ceilingScope, ceilingSectionsOpen, wallThickness, materialsOpen, message}` and its actions in [uiStore.ts](../../apps/web/src/store/uiStore.ts). `themePref` and `systemDark` are also in `UiState` (see [app-theme.md](app-theme.md)). Only `helpers`, `lengthMode`, `themePref` and `quality` are persisted (to `localStorage`, per device, under `rp.helpers`, `rp.lengthMode`, `rp.theme` and `rp.quality`, through [localPrefs.ts](../../apps/web/src/persistence/localPrefs.ts) `readLocal` and `writeLocal`). The rest resets on reload. The layout (mode, arrangement and sizes) lives in a separate store described in [layout.md](layout.md).
- `saveStatus` and `saveMessage` in [projectStore.ts](../../apps/web/src/store/projectStore.ts).
- Local component state: the Projects and Library booleans in `Shell` (the Materials dialog's open flag is `materialsOpen` in `uiStore`, so the material picker's "Manage materials" link can open it), the name field in `ProjectsDialog`, the measured sizes in `PaneGrid`.

## Code map

Web UI:

- [main.tsx](../../apps/web/src/main.tsx) - `installTestHooks`, then renders `App` in StrictMode. [index.html](../../apps/web/index.html), [styles.css](../../apps/web/src/styles.css) - page and layout (`narrow-note` under 1024 px, `touch-action: none` on the plan).
- [App.tsx](../../apps/web/src/app/App.tsx) - bootstrap effect and the "Opening your project" message.
- [Shell.tsx](../../apps/web/src/app/Shell.tsx) - toolbar, narrow note, footer, `installShortcuts`, the Projects and Library state, and the three `ModuleFrame` windows (`PlanView`, lazy `Viewport`, panels) that it passes to `PaneGrid`. See [layout.md](layout.md) for [PaneGrid.tsx](../../apps/web/src/app/PaneGrid.tsx), [ModuleFrame.tsx](../../apps/web/src/app/ModuleFrame.tsx), [Splitter.tsx](../../apps/web/src/app/Splitter.tsx), [layout.ts](../../apps/web/src/app/layout.ts) and [layoutStore.ts](../../apps/web/src/app/layoutStore.ts). The theme is wired up outside it, by `startThemeSync` in `main.tsx` (see [app-theme.md](app-theme.md)).
- [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - `TOOLS`, `HELPERS`, `PRESETS`, the opening kind picker (kinds from [openingKinds.ts](../../apps/web/src/store/openingKinds.ts)), the Lengths select (`length-mode`, labelled with `FieldLabel` and the `length-mode` hint), the Snap menu, the Layout select and the Theme buttons. Helper checkboxes use `CheckWithHint`, and Grid and Rotate by use `FieldLabel`; see [property-hints.md](property-hints.md).
- [HoverMenu.tsx](../../apps/web/src/app/HoverMenu.tsx) - `HoverMenu`, a button with a panel under it, and `useCloseMenu` for content inside it. The button has `aria-haspopup`, `aria-expanded` and `aria-controls`; the panel is a `role="group"` with an `aria-label` and its content is rendered only while open. It opens on pointer enter, on focus within and on click; a click pins it, so touch works. It closes `CLOSE_DELAY_MS` (150 ms) after the pointer leaves unless pinned or holding focus, on a press outside (a hint popover counts as inside) and on Escape, which stops there and returns focus to the button without reopening it. The panel is `position: fixed` under the button, kept inside the viewport, with `z-index: 30` and only theme tokens.
- [PropsModule.tsx](../../apps/web/src/app/PropsModule.tsx) - the Properties module body: Library panel, then the Properties and Items tabs. [MessageBanner.tsx](../../apps/web/src/app/MessageBanner.tsx) - the message banner both tabs show.
- [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx) - selection routing to room, wall, opening, ceiling, object and lamp editors ([LightPanel.tsx](../../apps/web/src/app/LightPanel.tsx)); the message banner; the empty-selection hint ("Select a room, wall, opening, ceiling section or object to edit it.").
- [SkyControls.tsx](../../apps/web/src/app/SkyControls.tsx) - the time, date and mood overlay on the 3D pane.
- [SaveStatus.tsx](../../apps/web/src/app/SaveStatus.tsx), [ProjectsDialog.tsx](../../apps/web/src/app/ProjectsDialog.tsx), [MaterialsDialog.tsx](../../apps/web/src/app/MaterialsDialog.tsx) (the file input and drop target for photos live here), [CalibrationDialog.tsx](../../apps/web/src/materials/CalibrationDialog.tsx), [bootstrap.ts](../../apps/web/src/app/bootstrap.ts).
- [fields.tsx](../../apps/web/src/app/fields.tsx) - `LengthField`, `NumberField`, `TextField` (each takes an optional `hint`), `SelectField` and `SliderField` (preview while dragging, one commit on release). [InfoHint.tsx](../../apps/web/src/app/InfoHint.tsx) and [hints.ts](../../apps/web/src/app/hints.ts) are described in [property-hints.md](property-hints.md).
- [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) - `handleKey`, `escapeKey`, `installShortcuts` (reference-counted: the listener is attached by the first owner and removed when the last cleanup runs; each cleanup is idempotent), `shortcutsInstalled` (true while any owner holds it), `isTyping`, `stepBack`, `TOOL_KEYS`.
- [testHooks.ts](../../apps/web/src/app/testHooks.ts) - E2E hooks; see [testing.md](testing.md).

Web store:

- [uiStore.ts](../../apps/web/src/store/uiStore.ts) - UI state.

## Key flows

1. `Shell` renders `Toolbar`, the narrow note, `PaneGrid` (or the lazy `MakerView` while the maker is open) (which holds a `ModuleFrame` each for `PlanView`, `Viewport` (lazy) and `PropsModule`: `LibraryPanel` when toggled, then the Properties and Items tabs), `SaveStatus`, `ProjectsDialog`, the lazy `MaterialsDialog` (when toggled) and the lazy `CalibrationDialog` (while `uiStore.calibration` is set, opened by a photo upload or Calibrate again; see [materials.md](materials.md)).
2. Messages: store actions call `fail(message)` -> `uiStore.setMessage` -> the `MessageBanner` in the Properties and Items tabs. Many actions return false with a message. The banner shows one message at a time.
3. Save status: `projectStore.saveStatus` -> `SaveStatus` (saved, saving, unsaved, error with message).
4. Keys (`handleKey`): Ctrl/Cmd+Z, with Shift for redo, Ctrl+Y; Ctrl+G, Ctrl+Shift+G; Ctrl+D; Escape (`escapeKey`: abandons a drag, else abandons a 3D move drag or disarms the object armed for moving in 3D, else cancels the tool, else steps the selection back, and only then leaves Full screen); Delete or Backspace (objects, lamps and the other selections); R to rotate (objects and lamps); arrow keys to nudge objects and lamps (10 mm, Shift 100 mm); V, W, D, C, B, S, M for tools; 1 to 6 toggle helpers.

## Rules and invariants

- While the maker is open `handleKey` passes the key to the maker's handler and does nothing else (after the typing and divider checks); see [maker.md](maker.md).
- Shortcuts are ignored while typing in INPUT, TEXTAREA, SELECT or contentEditable (`isTyping`). A checkbox input is not typing: it uses only Space, so a focused checkbox (the Snap menu's helpers) still lets the digits, tool keys and Ctrl+Z through. A hint icon is not treated as typing: every key pressed on it reaches the shortcuts except Escape, which a focused or pinned hint consumes (see [property-hints.md](property-hints.md)). While a divider (`role="separator"`) has focus, only its movement keys (arrows, Home, End) are ignored; all other shortcuts still work, and Escape clears the selection and cancels the tool.
- Escape (`escapeKey`) runs in order: abandon a drag in progress (Properties, small window or divider), abandon a drag that moves an object in the 3D view and otherwise disarm the armed object (`escapeMove3d` in [move3d.ts](../../apps/web/src/store/move3d.ts); either one ends the Escape), cancel the tool, clear a ceiling room scope, step the selection back (part, object, group, nothing; a selected room is cleared), and only when none of those had anything to do leave the Full screen layout. The Layout select calls `escapeKey` from its own key handler, because the global handler ignores a focused select. An Escape that closes an open Snap menu is consumed by `HoverMenu` and does not reach `handleKey`, so the menu closes before anything is deselected. An Escape that closes a focused or pinned hint is consumed by the hint and does not reach `handleKey`; a hint that is only hovered does not consume it.
- Panels read the store through per-entity selectors, so an edit re-renders only the affected panel.
- UI shows lengths through `formatLength` and `LengthField` (see [units-and-length-input.md](units-and-length-input.md)).
- E2E specs rely on the `data-testid` attributes in `Toolbar` and `PropertiesPanel`; keep them stable.

## Tests

- [fields.test.tsx](../../apps/web/src/app/fields.test.tsx), [ProjectsDialog.test.tsx](../../apps/web/src/app/ProjectsDialog.test.tsx), [components.test.tsx](../../apps/web/src/objects/components.test.tsx) - fields, projects dialog, toolbar helper toggles and the Lengths select.
- Theme tests are listed in [app-theme.md](app-theme.md).
- [HoverMenu.test.tsx](../../apps/web/src/app/HoverMenu.test.tsx) - hover opens, leaving closes after the delay, focus keeps it open, click pins, Escape closes and returns focus, a press outside closes. [components.test.tsx](../../apps/web/src/objects/components.test.tsx) also covers the Snap menu: its count, and the digit shortcuts with a menu checkbox focused.
- Hint tests are listed in [property-hints.md](property-hints.md). Tab tests are in [items-panel.md](items-panel.md).
- Layout tests are listed in [layout.md](layout.md). Lighting control tests are listed in [environment-lighting.md](environment-lighting.md).
- All e2e specs in [e2e](../../e2e) drive the toolbar and panels.

## Known gaps and decisions

- Layout modes and their limits are in [layout.md](layout.md); there is no collapse for a window.
- Narrow screens only get a note (see Purpose).
- No settings UI, no export or import, no help or shortcut list; the footer lists plan tool keys only.
- The plan is pointer-only; there is no keyboard route into the SVG.
