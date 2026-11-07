# App shell

Status: Built. PRD: [Non-functional requirements](../PRD.md#non-functional-requirements). Related: [property-hints.md](property-hints.md), [plan-view.md](plan-view.md), [objects.md](objects.md), [object-snapping.md](object-snapping.md), [projects-and-persistence.md](projects-and-persistence.md), [history.md](history.md).

## Purpose

A single page with a fixed layout. Today's layout is not responsive and is not user-configurable.

- Toolbar (top): project name (opens the Projects dialog), Undo, Redo, tool buttons, opening type (while the Door/window tool is active), section height (while the Ceiling tool is active), grid step, add-preset buttons, Import GLB, Library, six helper checkboxes with a grid-step select and All on / All off, and the rotation step.
- Left: the plan. Right: the 3D view above; below it the Library panel (when open) and the Properties panel (selection editor and message banner).
- Most property labels, and the toolbar's grid, rotation and helper controls, carry a circled "i" hint; see [property-hints.md](property-hints.md).
- Footer: save status and a hint line that lists the plan tool keys and the Alt rule.
- Shortcuts are global except while typing in an input.

Narrow screens: below 1024 px wide a note appears ("Room Planner needs a window at least 1024 px wide for drawing and editing"), but nothing is hidden or disabled. The PRD and TECH_SPEC want wall drawing and part editing to be desktop-only; that is not enforced.

Not built: a settings UI (site, north, storage, converter), export and import, a help screen, and a shortcut list.

## Data model

- `UiState {tool, selection, helpers, planGrid, rotationStep, openingKind, ceilingHeight, wallThickness, message}` and its actions in [uiStore.ts](../../apps/web/src/store/uiStore.ts). Only `helpers` is persisted (to `localStorage`, per device, through [localPrefs.ts](../../apps/web/src/persistence/localPrefs.ts) `readLocal` and `writeLocal`). The rest resets on reload.
- `saveStatus` and `saveMessage` in [projectStore.ts](../../apps/web/src/store/projectStore.ts).
- Local component state: the Projects and Library booleans in `Shell`, the name field in `ProjectsDialog`.

## Code map

Web UI:

- [main.tsx](../../apps/web/src/main.tsx) - `installTestHooks`, then renders `App` in StrictMode. [index.html](../../apps/web/index.html), [styles.css](../../apps/web/src/styles.css) - page and layout (`narrow-note` under 1024 px, `touch-action: none` on the plan).
- [App.tsx](../../apps/web/src/app/App.tsx) - bootstrap effect and the "Opening your project" message.
- [Shell.tsx](../../apps/web/src/app/Shell.tsx) - layout, lazy `Viewport`, narrow note, footer, `installShortcuts`.
- [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - `TOOLS`, `HELPERS`, `OPENING_KINDS`, `PRESETS`. Helper checkboxes use `CheckWithHint`, and Grid and Rotate by use `FieldLabel`; see [property-hints.md](property-hints.md).
- [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx) - selection routing to wall, opening, ceiling and object editors; the message banner; the empty-selection hint.
- [SaveStatus.tsx](../../apps/web/src/app/SaveStatus.tsx), [ProjectsDialog.tsx](../../apps/web/src/app/ProjectsDialog.tsx), [bootstrap.ts](../../apps/web/src/app/bootstrap.ts).
- [fields.tsx](../../apps/web/src/app/fields.tsx) - `LengthField`, `NumberField`, `TextField` (each takes an optional `hint`). [InfoHint.tsx](../../apps/web/src/app/InfoHint.tsx) and [hints.ts](../../apps/web/src/app/hints.ts) are described in [property-hints.md](property-hints.md).
- [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) - `handleKey`, `installShortcuts` (reference-counted: the listener is attached by the first owner and removed when the last cleanup runs; each cleanup is idempotent), `shortcutsInstalled` (true while any owner holds it), `isTyping`, `stepBack`, `TOOL_KEYS`.
- [testHooks.ts](../../apps/web/src/app/testHooks.ts) - E2E hooks; see [testing.md](testing.md).

Web store:

- [uiStore.ts](../../apps/web/src/store/uiStore.ts) - UI state.

## Key flows

1. `Shell` renders `Toolbar`, the narrow note, `PlanView`, `Viewport` (lazy), `LibraryPanel` (when toggled), `PropertiesPanel`, `SaveStatus` and `ProjectsDialog` (when toggled).
2. Messages: store actions call `fail(message)` -> `uiStore.setMessage` -> the `PropertiesPanel` banner. Many actions return false with a message. The banner shows one message at a time.
3. Save status: `projectStore.saveStatus` -> `SaveStatus` (saved, saving, unsaved, error with message).
4. Keys (`handleKey`): Ctrl/Cmd+Z, with Shift for redo, Ctrl+Y; Ctrl+G, Ctrl+Shift+G; Ctrl+D; Escape; Delete or Backspace; R to rotate; arrow keys to nudge (10 mm, Shift 100 mm); V, W, D, C, B, S, M for tools; 1 to 6 toggle helpers.

## Rules and invariants

- Shortcuts are ignored while typing in INPUT, TEXTAREA, SELECT or contentEditable, (`isTyping`). A hint icon is not treated as typing: every key pressed on it reaches the shortcuts except Escape, which a focused or pinned hint consumes (see [property-hints.md](property-hints.md)).
- Escape cancels the tool, then steps the selection back (part, object, group, nothing). An Escape that closes a focused or pinned hint is consumed by the hint and does not reach `handleKey`; a hint that is only hovered does not consume it.
- Panels read the store through per-entity selectors, so an edit re-renders only the affected panel.
- UI shows lengths through `formatLength` and `LengthField` (see [units-and-length-input.md](units-and-length-input.md)).
- E2E specs rely on the `data-testid` attributes in `Toolbar` and `PropertiesPanel`; keep them stable.

## Tests

- [fields.test.tsx](../../apps/web/src/app/fields.test.tsx), [ProjectsDialog.test.tsx](../../apps/web/src/app/ProjectsDialog.test.tsx), [components.test.tsx](../../apps/web/src/objects/components.test.tsx) - fields, projects dialog, toolbar helper toggles.
- Hint tests are listed in [property-hints.md](property-hints.md).
- All e2e specs in [e2e](../../e2e) drive the toolbar and panels.

## Known gaps and decisions

- Fixed layout: plan on the left, 3D and panels on the right. No resizable panes and no collapse.
- Narrow screens only get a note (see Purpose).
- No settings UI, no export or import, no help or shortcut list; the footer lists plan tool keys only.
- The plan is pointer-only; there is no keyboard route into the SVG.
