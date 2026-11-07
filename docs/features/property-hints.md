# Property hints

Status: Built. PRD: [Non-functional requirements](../PRD.md#non-functional-requirements). Related: [app-shell.md](app-shell.md), [units-and-length-input.md](units-and-length-input.md), [walls.md](walls.md), [openings.md](openings.md), [objects.md](objects.md).

## Purpose

A small circled "i" button sits beside a property label and explains the property in one plain-language sentence, so a user does not need to know terms such as sill, hinge or resize rule. The explanation opens when the mouse is over the icon, when the icon has keyboard focus, or after a click or tap (a click pins it open; a second click closes it). It closes on Escape, on blur, when the mouse leaves, and when the pointer goes down elsewhere.

Hints appear on wall, opening and ceiling fields, object, part and resize-rule fields, the Import GLB size fields, the library item fields, the multi-selection Align group, and in the toolbar next to Grid, the opening type, section height, Rotate by, and each placement helper. The PRD does not ask for hints.

## Data model

- `HINTS` and `HintKey` in [hints.ts](../../apps/web/src/app/hints.ts): a constant map from a hint key to its sentence. Keys are grouped by area (`wall-*`, `opening-*`, `ceiling-*`, `object-*`, `part-*`, `resize-*`, `glb-*`, `library-*`, `multi-align`, and toolbar keys such as `grid`, `rotate-by`, `helper-*`).
- Nothing is stored or persisted. Open state is local component state in `InfoHint` (hover, focus, pinned).

## Code map

Web UI:

- [hints.ts](../../apps/web/src/app/hints.ts) - the hint texts.
- [InfoHint.tsx](../../apps/web/src/app/InfoHint.tsx) - `InfoHint` (the button and its popover), `FieldLabel` (a label followed by its icon), `CheckWithHint` (a checkbox row with the icon outside the label), `hintIdFor` (the popover id for a control id).
- [fields.tsx](../../apps/web/src/app/fields.tsx) - `LengthField`, `NumberField` and `TextField` take an optional `hint` prop, and `LengthField` also a `hintLabel`. They render `FieldLabel` and set `aria-describedby` on the input.
- [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx) - wall, opening and ceiling hints. Wall face titles use `InfoHint` directly.
- [ObjectInspector.tsx](../../apps/web/src/objects/ObjectInspector.tsx), [MultiSelectPanel.tsx](../../apps/web/src/objects/MultiSelectPanel.tsx), [ImportGlb.tsx](../../apps/web/src/objects/ImportGlb.tsx), [LibraryPanel.tsx](../../apps/web/src/objects/library/LibraryPanel.tsx) - object, part, resize-rule, align, GLB size and library hints.
- [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - hints for grid, opening type, section height, helpers, grid snap step and Rotate by.
- [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) - `isTyping` also treats any target inside `.info-hint` as typing.
- [styles.css](../../apps/web/src/styles.css) - `field-label`, `check-with-hint`, `info-hint-wrap`, `info-hint` and `info-pop` classes.

## Key flows

1. A screen renders a field with `hint="<key>"`, or uses `FieldLabel`, `CheckWithHint` or `InfoHint` directly. `FieldLabel` renders the label and an `InfoHint` whose `popId` is `hintIdFor(htmlFor)`.
2. The field's control sets `aria-describedby={hintIdFor(id)}`, so the sentence is also its accessible description. `InfoHint` renders the sentence in a `role="tooltip"` element, portaled to `document.body` and hidden while closed.
3. Opening: hover, focus or a click sets the matching state in `InfoHint`. `place` then positions the fixed popover from the icon: centred below it, flipped above when it does not fit, kept 8 px from the window edges. It is repositioned on window resize and on any scroll, because the panels scroll.
4. Closing: Escape (handled with `stopPropagation`, so it does not clear the selection), blur, mouse leave, a second click, or `pointerdown` outside the icon and popover.
5. Key events inside the icon's wrapper stop propagating, and `isTyping` ignores them, so shortcuts never fire from the icon.

## Rules and invariants

- Every key used by a screen exists in `HINTS`, and every entry in `HINTS` is used by some screen (checked by [hints.test.ts](../../apps/web/src/app/hints.test.ts)). Each hint is one short sentence under 180 characters.
- The icon sits outside the `label` element, so clicking it never focuses or toggles the control it follows. In a checkbox row it is outside the label as well.
- The control, not the icon, keeps focus when the icon is hovered.
- The icon's accessible name is "About {label}". Use `hintLabel` when the label text changes with the selection, as the wall length label does.
- Hint text must match the behaviour in the feature docs. When a rule changes, update the sentence in `hints.ts` and the feature doc together.
- Keys 1 to 6 for the helpers are named in the helper hint sentences, not in a tooltip.

## Tests

- [InfoHint.test.tsx](../../apps/web/src/app/InfoHint.test.tsx) - open and close by hover, focus, click, Escape and outside press; shortcuts do not see the keys.
- [hints.test.ts](../../apps/web/src/app/hints.test.ts) - keys match the screens; sentence length and shape.
- [fields.test.tsx](../../apps/web/src/app/fields.test.tsx) - `LengthField` with a hint: label, commit, focus, description, `hintLabel`.
- [PropertiesPanel.test.tsx](../../apps/web/src/app/PropertiesPanel.test.tsx) - hints on wall fields, skirting checkbox untouched by the icon, keys on an icon leave the selection alone.
- [components.test.tsx](../../apps/web/src/objects/components.test.tsx) - clicking a helper hint does not toggle the helper.
- [property-hints.spec.ts](../../e2e/property-hints.spec.ts) - the thickness hint on hover and Escape; opening from the keyboard.

## Known gaps and decisions

- Hints are English only and fixed in code. There is no translation layer.
- The popover is portaled to `document.body` with fixed positioning, so it does not follow the icon if something moves it without a scroll or resize event.
- The helper checkboxes no longer have a `title` tooltip with their shortcut key. The key number is in the hint text instead.
- Not every control has a hint. For example the project name and the Name fields of objects and parts have none.
- Escape pressed while an open hint exists (anywhere on the page) is swallowed by the hint and does not reach the app. Any key pressed on a focused icon is swallowed even when the hint is closed.
