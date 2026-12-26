# Property hints

Status: Built. PRD: [Non-functional requirements](../PRD.md#non-functional-requirements). Related: [app-shell.md](app-shell.md), [units-and-length-input.md](units-and-length-input.md), [walls.md](walls.md), [openings.md](openings.md), [objects.md](objects.md).

## Purpose

A small circled "i" button sits beside a property label and explains the property in one plain-language sentence, so a user does not need to know terms such as sill, hinge or resize rule. The explanation opens when the mouse is over the icon, when the icon has keyboard focus, or after a click or tap (a click pins it open; a second click closes it). It closes on Escape (only when the icon is focused or the hint is pinned), on blur, when the mouse leaves, and when the pointer goes down elsewhere. A pinned hint stays open while you click or select text inside it. Every other key pressed on a focused icon still reaches the app's shortcuts.

Hints appear on wall, opening, room and ceiling fields, object, part and resize-rule fields, the Import GLB size fields, the library item fields, the multi-selection Align group, and in the toolbar next to Grid, the opening type, section height, Rotate by, and each placement helper. The PRD does not ask for hints.

## Data model

- `HINTS` and `HintKey` in [hints.ts](../../apps/web/src/app/hints.ts): a constant map from a hint key to its sentence. Keys are grouped by area (`wall-*`, `opening-*`, `room-*`, `ceiling-*`, `object-*`, `part-*` (including the two L-shape arm fields), `resize-*`, `glb-*`, `library-*`, `multi-align`, and toolbar keys such as `grid`, `length-mode`, `rotate-by`, `helper-*`; `wall-length-centre` is the centre-line variant of `wall-length`).
- Nothing is stored or persisted. Open state is local component state in `InfoHint` (hover, focus, pinned).

## Code map

Web UI:

- [hints.ts](../../apps/web/src/app/hints.ts) - the hint texts. The two ceiling ranges are built from `MIN_CEILING_HEIGHT` and `MAX_CEILING_HEIGHT` and `formatLength`.
- [InfoHint.tsx](../../apps/web/src/app/InfoHint.tsx) - `InfoHint` (the button and its popover), `FieldLabel` (a label followed by its icon), `CheckWithHint` (a checkbox row with the icon outside the label; takes a `controlId`), `HintGroup` (a fieldset whose legend is the title with the icon beside it), `hintIdFor` (the popover id for a control id).
- [LightPanel.tsx](../../apps/web/src/app/LightPanel.tsx), [SkyControls.tsx](../../apps/web/src/app/SkyControls.tsx) - the lamp, environment light, time, date and mood hints (keys `light-kind`, `light-on`, `light-preset`, `light-kelvin`, `light-lumens`, `light-beam`, `light-tilt`, `light-yaw`, `light-direction`, `light-length`, `light-x`, `light-z`, `light-height`, `env-light`, `time-of-day`, `sky-date`, `sky-mood`); the Toolbar adds `quality`, `site-city`, `site-lat`, `site-lng` and `site-north`. `SliderField` and `SelectField` in [fields.tsx](../../apps/web/src/app/fields.tsx) take a `hint` too.
- [fields.tsx](../../apps/web/src/app/fields.tsx) - `LengthField`, `NumberField` and `TextField` take an optional `hint` prop, and `LengthField` also a `hintLabel` and a `hintSuffix`. They render `FieldLabel` and set `aria-describedby` on the input.
- [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx) - wall, opening (including `opening-opacity` on the window Opacity slider, a `SliderField` with a hint) and ceiling hints. Wall face groups use `HintGroup`; the skirting and crown checkboxes take ids from the side.
- [ObjectInspector.tsx](../../apps/web/src/objects/ObjectInspector.tsx), [MultiSelectPanel.tsx](../../apps/web/src/objects/MultiSelectPanel.tsx), [ImportGlb.tsx](../../apps/web/src/objects/ImportGlb.tsx), [LibraryPanel.tsx](../../apps/web/src/objects/library/LibraryPanel.tsx) - object, part, resize-rule, align, GLB size and library hints.
- [LightingMenu.tsx](../../apps/web/src/app/LightingMenu.tsx) - the `quality` and `site-*` hints now sit inside the Lighting menu panel (and `quality`, labelled "L.Quality", also in the phone sidebar; `env-light`, `sky-mood`, `time-of-day` and `sky-date` sit in the phone sidebar as well as the desktop overlay and Environment Light menu (one shared `SkyFields`); the `sky-mood` hint also says a mood sets the time). `opening-tool-type` is the heading hint of the Door and Window menus ([OpeningMenu.tsx](../../apps/web/src/app/OpeningMenu.tsx)), with a `-door` or `-window` suffix on its test id; the popover rules below for the Snap menu apply to it too.
- [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - hints for grid, the Lengths select, opening type, section height, helpers, grid snap step and Rotate by. The helper and grid snap step hints sit inside the Snap menu (see [app-shell.md](app-shell.md)); the popover's `z-index` (40) is above the menu panel's (30), and a press inside a popover does not close the menu.
- [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) - `isTyping` no longer treats the icon specially, so shortcuts work while an icon has focus.
- [styles.css](../../apps/web/src/styles.css) - `field-label`, `check-with-hint`, `info-hint-wrap`, `info-hint` and `info-pop` classes. A label and its icon share the first column of the form row (UI rules in [app-shell.md](app-shell.md)).

## Key flows

1. A screen renders a field with `hint="<key>"`, or uses `FieldLabel`, `CheckWithHint` or `InfoHint` directly. `FieldLabel` renders the label and an `InfoHint` whose `popId` is `hintIdFor(htmlFor)`.
2. The field's control sets `aria-describedby={hintIdFor(id)}`, so the sentence is also its accessible description. `InfoHint` renders the sentence in a `role="tooltip"` element, portaled to `document.body` and hidden while closed.
3. Opening: hover, focus or a click sets the matching state in `InfoHint`. `place` then positions the fixed popover from the icon: centred below it, flipped above when it does not fit, kept 8 px from the window edges. It is repositioned on window resize and on any scroll, because the panels scroll.
4. Closing: Escape, blur, mouse leave, a second click, or `pointerdown` outside the icon and popover. While open, a document `pointerdown` listener records in a `pressInPop` ref whether the press went down inside the popover; the blur that press causes then does not unpin the hint. The ref is cleared on `pointerup`. The popover is not focusable.
5. Keys: the wrapper's `onKeyDown` does nothing unless the key is Escape and the icon is focused or pinned; then it stops propagation and closes the hint. While a hint is pinned, a separate document keydown listener does the same for Escape pressed anywhere. With one hint focused and another hovered, Escape closes the focused one and is consumed; the hovered one stays. A hover-only hint does not consume Escape, so it reaches the app (cancel tool, clear selection). All other keys pass through, so Delete, `r` and tool keys work with an icon focused.
6. Test ids: the icon's test id is `hint-<key>`, or `hint-<key>-<suffix>` when a `hintSuffix` is given. Skirting and crown use the side (`left`, `right`), and the trim Height and Depth fields use `<side>-<kind>`; the per-room wall length uses the room index. A key that occurs once keeps the plain id.

## Rules and invariants

- Every key used by a screen exists in `HINTS`, and every entry in `HINTS` is used by some screen (checked by [hints.test.ts](../../apps/web/src/app/hints.test.ts)). Each hint is one short sentence under 180 characters.
- The icon sits outside the `label` element, so clicking it never focuses or toggles the control it follows. In a checkbox row it is outside the label as well, and the checkbox carries `id` and `aria-describedby={hintIdFor(controlId)}` so its description is the hint.
- A group's accessible name is its title alone: `HintGroup` names the fieldset from a span holding the title, with the icon inside the legend but outside that span. Never put `aria-hidden` on the focusable icon.
- Escape is consumed only by a focused or pinned hint. Every other key is passed through.
- Test ids under `hint-` are unique on a screen, including a wall between two rooms.
- The control, not the icon, keeps focus when the icon is hovered.
- The icon's accessible name is "About {label}". Use `hintLabel` when the label text changes with the selection, as the wall length label does.
- The wall face groups are headed by the face name from `faceLabels` (room, Outside or compass), not "Left face" and "Right face"; the hint text still explains the left and right of the wall direction.
- Hint text must match the behaviour in the feature docs. When a rule changes, update the sentence in `hints.ts` and the feature doc together.
- Ceiling range texts come from the geometry constants, so they follow the limits.
- Keys 1 to 6 for the helpers are named in the helper hint sentences, not in a tooltip.

## Tests

- [InfoHint.test.tsx](../../apps/web/src/app/InfoHint.test.tsx) - open and close by hover, focus, click, Escape and outside press; pinned Escape is consumed and a following Delete reaches the window; hover-only Escape reaches it; a focused hint plus a hovered one (Escape closes only the focused); a press inside a pinned popover keeps it open; `HintGroup` name.
- [hints.test.ts](../../apps/web/src/app/hints.test.ts) - keys match the screens; sentence length and shape.
- [fields.test.tsx](../../apps/web/src/app/fields.test.tsx) - `LengthField` with a hint: label, commit, focus, description, `hintLabel`.
- [PropertiesPanel.test.tsx](../../apps/web/src/app/PropertiesPanel.test.tsx) - the Opacity slider's hint, hints on wall fields, skirting checkbox untouched by the icon and described by its hint, Delete and `r` act from a focused icon while Escape only closes the hint, unique test ids on a two-room wall, face groups named by their titles.
- [store.test.ts](../../apps/web/src/store/store.test.ts) - the ceiling height message and the new-section height range.
- [components.test.tsx](../../apps/web/src/objects/components.test.tsx) - clicking a helper hint (in the open Snap menu) does not toggle the helper.
- [property-hints.spec.ts](../../e2e/property-hints.spec.ts) - the thickness hint on hover and, once pinned, Escape; opening from the keyboard and a tool key working from the focused icon; Escape while hovering clears the selection; clicking inside a pinned popover keeps it open.

## Known gaps and decisions

- Hints are English only and fixed in code. There is no translation layer.
- The popover is portaled to `document.body` with fixed positioning, so it does not follow the icon if something moves it without a scroll or resize event.
- The helper checkboxes no longer have a `title` tooltip with their shortcut key. The key number is in the hint text instead.
- Not every control has a hint. For example the project name and the Name fields of objects and parts have none.
- The helper hint sentences name the shortcut keys 1 to 6 by hand, copied from `shortcuts.ts`, so they can drift from the real key map. Left as a known tidy-up.
