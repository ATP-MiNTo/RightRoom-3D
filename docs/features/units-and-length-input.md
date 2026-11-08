# Units and length input

Status: Built. PRD: [Room builder](../PRD.md#room-builder), [Non-functional requirements](../PRD.md#non-functional-requirements). Related: [property-hints.md](property-hints.md), [walls.md](walls.md), [objects.md](objects.md), [app-shell.md](app-shell.md).

## Purpose

All lengths are stored as integer millimetres and shown in centimetres with at most one decimal ("355 cm", "35.5 cm"). Typed input accepts an optional `mm`, `cm` or `m` suffix and defaults to cm. Invalid input shows an inline message. A wall length has two meanings, chosen by the Lengths select in the toolbar. Room face (the default) is the length between the room-side faces, like a tape measure inside the room: this is what the wall panel, the plan labels and the wall tool's typed numbers mean. Centre line is the length from node to node along the wall's centre line, whatever its thickness and corners. This matches the PRD (metric only, 1 mm accuracy, every dimension can be typed).

## Data model

- `LengthMode` (`'inner' | 'centre'`) and `lengthMode` in [uiStore.ts](../../apps/web/src/store/uiStore.ts): what a wall length means when it is typed and shown. Per device, in `localStorage` under `rp.lengthMode` through `readLocal` and `writeLocal`, `'inner'` by default and after a value it does not know. Nothing about it is saved in the project, except that a history entry for a wall length in centre-line mode carries `lengthMode: 'centre'` (see [history.md](history.md)).
- `Mm` and `LengthUnit` in [index.ts](../../packages/units/src/index.ts).
- `mm = z.number().int()` in [zod.ts](../../packages/schema/src/zod.ts) enforces integers on read.
- `Mm` is re-exported from [types.ts](../../packages/schema/src/types.ts).
- Nothing is persisted by this feature.

## Code map

Units:

- [index.ts](../../packages/units/src/index.ts) - `LengthParseError`, `roundMm`, `assertMm`, `tryParseLength`, `parseLength`, `formatLengthValue`, `formatLength`, `formatArea` (mm² as m² with 2 decimals, for display only), `toMetres`.

Schema:

- [zod.ts](../../packages/schema/src/zod.ts) - integer check on read.

Web UI:

- [fields.tsx](../../apps/web/src/app/fields.tsx) - `LengthField`, `NumberField`, `TextField`; the unit label is always "cm". Each field takes an optional `hint` (and `LengthField` a `hintLabel`) that adds an info icon beside the label; see [property-hints.md](property-hints.md).
- [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx), [ObjectInspector.tsx](../../apps/web/src/objects/ObjectInspector.tsx) - field use.
- [wall.tsx](../../apps/web/src/plan2d/tools/wall.tsx) - `commitTypedLength`.
- [typedFit.ts](../../packages/geometry/src/typedFit.ts) - `fitTypedLoop` and the corner arithmetic that turns a typed room-side length into a centre-line one.
- [ImportGlb.tsx](../../apps/web/src/objects/ImportGlb.tsx) - `tryParseLength`, `formatLengthValue`.
- [shapes.tsx](../../apps/web/src/plan2d/shapes.tsx), [PartsTree.tsx](../../apps/web/src/objects/PartsTree.tsx) - `formatLength` for labels.

Metre conversion (three.js boundary only): [mesh.ts](../../packages/geometry/src/mesh.ts), [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx), [partGeometry.ts](../../apps/web/src/viewport3d/partGeometry.ts), [cameraRig.ts](../../apps/web/src/viewport3d/cameraRig.ts), [glbFit.ts](../../apps/web/src/viewport3d/glbFit.ts), [objectTransform.ts](../../apps/web/src/viewport3d/objectTransform.ts). [glbScale.ts](../../packages/geometry/src/glbScale.ts) converts metres back to mm for imported models.

## Key flows

1. `LengthField` commit (Enter or blur): `tryParseLength` -> invalid sets an inline error; otherwise `onCommit(mm)` when the value changed (or `clearOnCommit` is set).
2. Wall tool typed length: `parseLength` -> `place` at start + direction * (length + thickness), remembering the typed room-side length; when the chain closes a loop the walls are refitted so the typed length is exact (`fitTypedLoop`). In centre-line mode it is `place` at start + direction * length and nothing is refitted. See [walls.md](walls.md).
3. Wall panel length: room face mode edits the inner length of the wall in each room it encloses (`setWallInnerLength`); centre-line mode edits the one centre-line length (`setWallCentreLength`).

## Rules and invariants

- Every stored length is an integer. `roundMm` is applied at commit points (wall draw and move, `setInnerLength`, object `writeBoxes` and `placeObjects`), not inside solver loops.
- Display goes through `formatLength` or `formatLengthValue`; parsing through `parseLength` or `tryParseLength`.
- Convert to metres only at the three.js boundary.

## Tests

- [index.test.ts](../../packages/units/src/index.test.ts) - rounding, parsing, formatting.
- [fields.test.tsx](../../apps/web/src/app/fields.test.tsx) - length field behaviour, including a `LengthField` with a hint.

## Known gaps and decisions

- `assertMm` has no app caller.
- Swivel, tilt and pivot use `NumberField`; the range check (tilt and pivot in [-90, 90]) lives in the actions, and the swivel has none. Elevation is a `LengthField`.
- The unit label is always "cm"; there is no unit setting (the PRD is metric only).
