# App shell

Status: Built. PRD: [Non-functional requirements](../PRD.md#non-functional-requirements). Related: [versioning.md](versioning.md), [maker.md](maker.md), [materials.md](materials.md), [app-theme.md](app-theme.md), [property-hints.md](property-hints.md), [layout.md](layout.md), [plan-view.md](plan-view.md), [objects.md](objects.md), [object-snapping.md](object-snapping.md), [projects-and-persistence.md](projects-and-persistence.md), [history.md](history.md).

## Purpose

A single page. The window layout (four modes, module title bars, floating Properties, draggable dividers and their stored sizes) is described in [layout.md](layout.md). It has a view-only phone shell at 767 px and below (see Phone mode).

- Toolbar (top): project name (opens the Projects dialog), Undo, the History menu (a clock button, see [history.md](history.md)), Redo, tool buttons, opening type (while the Door/window tool is active), section height (while the Ceiling tool is active), grid step, the Lengths select (Room face or Centre line, with a hint; see [units-and-length-input.md](units-and-length-input.md)), add-preset buttons, Import GLB, Library, Materials (opens the Materials dialog, see [materials.md](materials.md)), a Snap menu (six helper checkboxes and a grid-step select, shown on hover, focus or click; the button reads "Snap (n/6)" for the helpers that are on), the rotation step, the Layout select, the Lighting menu (one button that opens a panel on hover, focus or click, with an Add lamp section of seven kind buttons, the Quality select 1 to 5, and a Site section with city, latitude, longitude and north angle; see [environment-lighting.md](environment-lighting.md)) and the Theme buttons (Light, Auto, Dark; see [app-theme.md](app-theme.md)).
- Work area (`main`): three module windows, each with a title bar: the plan, the 3D view, and Properties (the Library panel when open, then two tabs: Properties, the selection editor and message banner, and Items, the list of all objects; see [items-panel.md](items-panel.md)). In the Default layout the plan is on the left and the 3D view is above Properties on the right, in any arrangement; the other modes and the floating Properties are in [layout.md](layout.md).
- Most property labels, and the toolbar's grid, rotation and helper controls, carry a circled "i" hint; see [property-hints.md](property-hints.md).
- While the 3D maker is open (see [maker.md](maker.md)) the work area shows the maker instead of the three windows and the design toolbar is hidden (the maker has its own); the footer stays. `useAppView` in [appViewStore.ts](../../apps/web/src/app/appViewStore.ts) holds the view and is not persisted.
- Footer: save status, a hint line that lists the plan tool keys and the Alt rule, and the small app version (`v0.4.1` style) at the far right end; see [versioning.md](versioning.md).
- Shortcuts are global except while typing in an input.

Widths:

- 1024 px and wider: the full editor described above.
- 768 to 1023 px: the full editor plus a note ("Room Planner needs a window at least 1024 px wide for drawing and editing"); nothing is hidden or disabled. Below 1024 px the `.app` grid becomes a flex column so the note keeps its own height and the work area takes the rest.
- 767 px and narrower: phone mode, below.

Phone mode (view only). `Shell` picks `PhoneShell` instead of the editor when `usePhone()` is true: the media query `(max-width: 767px)` through `useMediaQuery` (`matchMedia` and `useSyncExternalStore`; false where `matchMedia` is missing, as in jsdom). It follows the window live, so rotating a tablet or resizing a desktop window swaps the shells without a reload; the project and the stores are shared, and the canvas is created again by the new tree and draws on mount. `PhoneShell` shows:

- A compact header: the project name as plain text (it opens nothing), the Light, Auto and Dark theme buttons, and the Quality select.
- The 3D view over the full remaining height and width, with the Environment light, time, date and mood overlay (`SkyControls`) so the room can still be seen under different light (the time, date and mood are disabled until the Environment light is on). Orbit and zoom touch gestures work; `touch-action: none` keeps them off the page scroll.
- A status line: "View only on phones. Open on a larger screen to edit.", with the small app version at its right end (both sit in the `.phone-bottom` row).

Hidden: the toolbar and every tool, the plan, the Properties and Items window, the Library and Materials dialogs, the Projects dialog, the Door swings toggle, the footer and its tool-key hint, and the narrow note. Not installed: the keyboard shortcuts. Not mounted in the 3D view: `MoveObject3d` and `MoveLamp3d` (`Viewport` takes `editable={false}`), so a double-click arms nothing and the move hint never shows. Bootstrap, autosave and the theme sync run as on desktop, so the project loads and the view shows it; nothing on a phone writes to the project except the site clock and mood that `SkyControls` sets (these are saved with the project, as on desktop) and the per-device theme and quality. The phone CSS is the `.phone*` rules and one `(max-width: 767px)` block at the end of [styles.css](../../apps/web/src/styles.css); the desktop rules are unchanged.

Over the 3D pane (`ViewportModule` in `Shell.tsx`) `SkyControls` adds the Environment light checkbox, time slider, date input and mood switch; see [environment-lighting.md](environment-lighting.md).

Not built: a settings UI (storage, converter), export and import, a help screen, and a shortcut list.

## Data model

- `UiState {tool, selection (kinds now include `light`), quality, previewDateTime, armedObject, propsTab, helpers, lengthMode, planGrid, rotationStep, openingKind, ceilingHeight, ceilingScope, ceilingSectionsOpen, wallThickness, materialsOpen, message}` and its actions in [uiStore.ts](../../apps/web/src/store/uiStore.ts). `themePref` and `systemDark` are also in `UiState` (see [app-theme.md](app-theme.md)). Only `helpers`, `lengthMode`, `themePref` and `quality` are persisted (to `localStorage`, per device, under `rp.helpers`, `rp.lengthMode`, `rp.theme` and `rp.quality`, through [localPrefs.ts](../../apps/web/src/persistence/localPrefs.ts) `readLocal` and `writeLocal`). The rest resets on reload. The layout (mode, arrangement and sizes) lives in a separate store described in [layout.md](layout.md).
- `saveStatus` and `saveMessage` in [projectStore.ts](../../apps/web/src/store/projectStore.ts).
- Local component state: the Projects and Library booleans in `Shell` (the Materials dialog's open flag is `materialsOpen` in `uiStore`, so the material picker's "Manage materials" link can open it), the name field in `ProjectsDialog`, the measured sizes in `PaneGrid`.

## Code map

Web UI:

- [main.tsx](../../apps/web/src/main.tsx) - `installTestHooks`, then renders `App` in StrictMode. [index.html](../../apps/web/index.html), [styles.css](../../apps/web/src/styles.css) - page and layout (`narrow-note` under 1024 px, `touch-action: none` on the plan).
- [App.tsx](../../apps/web/src/app/App.tsx) - bootstrap effect and the "Opening your project" message.
- [Shell.tsx](../../apps/web/src/app/Shell.tsx) - `Shell` chooses between `PhoneShell` and `DesktopShell`; `DesktopShell` holds the toolbar, narrow note, footer, `installShortcuts`, the Projects and Library state, and the three `ModuleFrame` windows (`PlanView`, `ViewportModule`, panels) that it passes to `PaneGrid`. [PhoneShell.tsx](../../apps/web/src/app/PhoneShell.tsx) - the view-only shell. [useMediaQuery.ts](../../apps/web/src/app/useMediaQuery.ts) - `useMediaQuery`, `usePhone`, `PHONE_QUERY`. [ViewportModule.tsx](../../apps/web/src/app/ViewportModule.tsx) - the lazy `Viewport` with the Door swings toggle, `SkyControls` and the move hint (`viewOnly` drops the toggle and the hint). See [layout.md](layout.md) for [PaneGrid.tsx](../../apps/web/src/app/PaneGrid.tsx), [ModuleFrame.tsx](../../apps/web/src/app/ModuleFrame.tsx), [Splitter.tsx](../../apps/web/src/app/Splitter.tsx), [layout.ts](../../apps/web/src/app/layout.ts) and [layoutStore.ts](../../apps/web/src/app/layoutStore.ts). The theme is wired up outside it, by `startThemeSync` in `main.tsx` (see [app-theme.md](app-theme.md)).
- [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - `TOOLS`, `HELPERS`, `PRESETS`, the opening kind picker (kinds from [openingKinds.ts](../../apps/web/src/store/openingKinds.ts)), the Lengths select (`length-mode`, labelled with `FieldLabel` and the `length-mode` hint), the Snap menu, the Layout select and the Appearance group. [LightingMenu.tsx](../../apps/web/src/app/LightingMenu.tsx) - `LightingMenu` (the Lighting button and its panel: `AddLamps` with the seven `add-lamp-<kind>` buttons, `QualitySelect`, `SiteFields`), which closes itself after a lamp is added. [ThemeSwitch.tsx](../../apps/web/src/app/ThemeSwitch.tsx) - the three theme buttons, shared by the toolbar and the phone header. Helper checkboxes use `CheckWithHint`, and Grid and Rotate by use `FieldLabel`; see [property-hints.md](property-hints.md).
- [HoverMenu.tsx](../../apps/web/src/app/HoverMenu.tsx) - `HoverMenu`, a button with a panel under it, and `useCloseMenu` for content inside it. The button has `aria-haspopup`, `aria-expanded` and `aria-controls`; the panel is a `role="group"` with an `aria-label` and its content is rendered only while open. It opens on pointer enter, on focus within and on click; a click pins it, so touch works. It closes `CLOSE_DELAY_MS` (150 ms) after the pointer leaves unless pinned or holding focus, on a press outside (a hint popover counts as inside) and on Escape, which stops there and returns focus to the button without reopening it. The panel is `position: fixed` under the button, kept inside the viewport, with `z-index: 30` and only theme tokens.
- [PropsModule.tsx](../../apps/web/src/app/PropsModule.tsx) - the Properties module body: Library panel, then the Properties and Items tabs. [MessageBanner.tsx](../../apps/web/src/app/MessageBanner.tsx) - the message banner both tabs show.
- [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx) - selection routing to room, wall, opening, ceiling, object and lamp editors ([LightPanel.tsx](../../apps/web/src/app/LightPanel.tsx)); the message banner; the empty-selection hint ("Select a room, wall, opening, ceiling section or object to edit it.").
- [SkyControls.tsx](../../apps/web/src/app/SkyControls.tsx) - the Environment light, time, date and mood overlay on the 3D pane.
- [AppVersion.tsx](../../apps/web/src/app/AppVersion.tsx) - the `v<version>` line from the build-time `__APP_VERSION__` (see [versioning.md](versioning.md)); last child of the desktop footer and the end of the phone bottom row.
- [SaveStatus.tsx](../../apps/web/src/app/SaveStatus.tsx), [ProjectsDialog.tsx](../../apps/web/src/app/ProjectsDialog.tsx), [MaterialsDialog.tsx](../../apps/web/src/app/MaterialsDialog.tsx) (the file input and drop target for photos live here), [CalibrationDialog.tsx](../../apps/web/src/materials/CalibrationDialog.tsx), [bootstrap.ts](../../apps/web/src/app/bootstrap.ts).
- [fields.tsx](../../apps/web/src/app/fields.tsx) - `LengthField`, `NumberField`, `TextField` (each takes an optional `hint`), `SelectField` and `SliderField` (preview while dragging, one commit on release). [InfoHint.tsx](../../apps/web/src/app/InfoHint.tsx) and [hints.ts](../../apps/web/src/app/hints.ts) are described in [property-hints.md](property-hints.md).
- [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) - `handleKey`, `escapeKey`, `installShortcuts` (reference-counted: the listener is attached by the first owner and removed when the last cleanup runs; each cleanup is idempotent), `shortcutsInstalled` (true while any owner holds it), `isTyping`, `stepBack`, `TOOL_KEYS`.
- [testHooks.ts](../../apps/web/src/app/testHooks.ts) - E2E hooks; see [testing.md](testing.md).

Web store:

- [uiStore.ts](../../apps/web/src/store/uiStore.ts) - UI state.

## Key flows

1. At 768 px and wider `Shell` renders `Toolbar`, the narrow note, `PaneGrid` (or the lazy `MakerView` while the maker is open) (which holds a `ModuleFrame` each for `PlanView`, `Viewport` (lazy) and `PropsModule`: `LibraryPanel` when toggled, then the Properties and Items tabs), `SaveStatus`, `ProjectsDialog`, the lazy `MaterialsDialog` (when toggled) and the lazy `CalibrationDialog` (while `uiStore.calibration` is set, opened by a photo upload or Calibrate again; see [materials.md](materials.md)).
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
- [useMediaQuery.test.tsx](../../apps/web/src/app/useMediaQuery.test.tsx), [PhoneShell.test.tsx](../../apps/web/src/app/PhoneShell.test.tsx) - the query hook (missing `matchMedia`, live changes, unsubscribe) and the phone shell (3D view, sky controls, theme, quality, status line; no tools, plan, Properties, shortcuts or moving; the desktop shell when the query does not match). [phone.spec.ts](../../e2e/phone.spec.ts) - at 390 x 844: no horizontal scroll, a canvas at least 300 px tall, the sky controls inside the screen, no tools, the time slider moves the sun, and the swap to the desktop shell at 1400 x 900 and back.
- [AppVersion.test.tsx](../../apps/web/src/app/AppVersion.test.tsx) - the version text equals the `VERSION` file; `Shell.test.tsx` (footer ends with it) and `PhoneShell.test.tsx` (shown next to the status line).
- [HoverMenu.test.tsx](../../apps/web/src/app/HoverMenu.test.tsx) - hover opens, leaving closes after the delay, focus keeps it open, click pins, Escape closes and returns focus, a press outside closes. [components.test.tsx](../../apps/web/src/objects/components.test.tsx) also covers the Snap menu: its count, and the digit shortcuts with a menu checkbox focused.
- Hint tests are listed in [property-hints.md](property-hints.md). Tab tests are in [items-panel.md](items-panel.md).
- Layout tests are listed in [layout.md](layout.md). Lighting control tests are listed in [environment-lighting.md](environment-lighting.md).
- All e2e specs in [e2e](../../e2e) drive the toolbar and panels.

## Known gaps and decisions

- Layout modes and their limits are in [layout.md](layout.md); there is no collapse for a window.
- Between 768 and 1023 px only a note is shown; below 768 px the app is view only (see Purpose). The PRD's Devices row (and the TECH_SPEC device table) lets phones and tablets make light edits, move, rotate and recolour objects. Decision: the owner chose view-only on phones, so that row is not met for phones; tablets at 768 px and wider keep the full editor. Editing on a phone, if wanted later, would need its own touch design.
- No settings UI, no export or import, no help or shortcut list; the footer lists plan tool keys only.
- The plan is pointer-only; there is no keyboard route into the SVG.
