# Object snapping

Status: Built. PRD: [Objects](../PRD.md#objects). Related: [objects.md](objects.md), [plan-view.md](plan-view.md), [openings.md](openings.md), [app-shell.md](app-shell.md).

## Purpose

While an object is dragged in the plan, up to six placement helpers adjust its position. Each has its own toggle in the toolbar's Snap menu (a hover menu whose button shows how many helpers are on, such as "Snap (4/6)"), and holding Alt during a drag turns them all off for that drag.

- Surface snap: flush to inner wall faces, rest on the floor, or stack on top of an object within 20 mm.
- Edge snap: object edges to neighbour edges within 20 mm.
- Alignment guides: centres or edges within 5 mm, drawn as guide lines.
- Grid snap: 1, 5 or 10 cm.
- Clearance zones: hatched front or side areas, flagged when they overlap another object.
- Collision: red outline on overlap with objects, walls, or door and casement-window swings (below 2100 mm); a double door zones each leaf.

This matches the PRD. Wall drawing uses a separate snap, described in [plan-view.md](plan-view.md).

## Data model

- `HelperSettings {surfaceSnap, edgeSnap, alignGuides, gridSnap, gridStep (10|50|100), clearance, collision}`, `DEFAULT_HELPERS`, `ALL_HELPERS_OFF`, `EDGE_SNAP_MM` (20), `GUIDE_SNAP_MM` (5), `SnapSubject`, `SnapNeighbour`, `WallFaceLine`, `Guide`, `SnapResult` in [snap.ts](../../packages/geometry/src/snap.ts).
- `OBB2`, `Clearance`, `PlacedItem`, `CollisionFlags`, `DOOR_HEIGHT` (2100) in [collision.ts](../../packages/geometry/src/collision.ts).
- `AabbGridIndex` with 1 m cells in [aabbIndex.ts](../../packages/geometry/src/aabbIndex.ts).
- Helper settings are persisted per device in `localStorage` under `rp.helpers` ([uiStore.ts](../../apps/web/src/store/uiStore.ts): `loadHelpers`, `saveHelpers`, `setHelper`), read and written through [localPrefs.ts](../../apps/web/src/persistence/localPrefs.ts). They are not in the project.
- `DragState {objectPositions, guides, flags}` in [dragStore.ts](../../apps/web/src/store/dragStore.ts).
- Object `clearance {front, back, left, right}` is stored on the object (see [objects.md](objects.md)).

## Code map

Geometry:

- [snap.ts](../../packages/geometry/src/snap.ts) - `snapPosition`: edge, guide and grid per axis, plus vertical snapping.
- [collision.ts](../../packages/geometry/src/collision.ts) - `footprintOBB`, `obbOverlap`, `swingZone`, `collisionFlags`.
- [aabbIndex.ts](../../packages/geometry/src/aabbIndex.ts) - spatial index used per drag.

Web UI:

- [objectDrag.ts](../../apps/web/src/plan2d/objectDrag.ts) - `beginDrag`, `DragController` (`move(mm, alt, elevation?)`), `wallFaceLines`, `swingZones`.
- [select.tsx](../../apps/web/src/plan2d/tools/select.tsx) - drag threshold, move and up wiring, guides overlay.
- [shapes.tsx](../../apps/web/src/plan2d/shapes.tsx) - `ObjectRect` clearance and collision styling.
- [clearance.ts](../../apps/web/src/objects/clearance.ts) - `planClearance`.
- [actions.ts](../../apps/web/src/objects/actions.ts) - `placeObjects`: the single commit on release.
- [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx) - 3D preview position from the drag store.
- [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - the Snap menu with the helper checkboxes and the grid-step select. [HoverMenu.tsx](../../apps/web/src/app/HoverMenu.tsx) - the menu itself. [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) - keys 1 to 6, which also work while a menu checkbox has focus.

## Key flows

1. Drag start: `selectTool.down` -> after a 4 px move -> `beginDrag`: `expandToLeaves`, skip locked, index every other top-level object (oriented box and height range) and the wall footprints in `AabbGridIndex`, build wall face lines and swing zones.
2. Each move: `want = start + delta`; query the index for neighbours inflated by 100 mm; `snapPosition` per axis (edge or surface target, then guide, then grid); then vertical snapping (stack on a neighbour top within 20 mm, else floor within 20 mm); flags from `collisionFlags` for each moving leaf when collision or clearance is on; `dragStore.setObjects(positions, guides, flags)`.
3. Release: `controller.end()` -> `dragStore.clear` -> `placeObjects(latest)`: one commit, false if nothing moved. Escape or a tool switch calls `cancel()`.
4. 3D drags use the same controller (see [viewport-3d.md](viewport-3d.md)): the pointer ray is mapped to the plan point on the horizontal plane at the object's elevation. A Shift-drag passes an elevation to `move(mm, alt, elevation)`: the dragged object's origin is raised to it (never below 0 for an upright one, and never lower than the lowest member of a selection allows), `snapPosition`'s floor and stacking snap apply to its lowest point, and the other members of a multi-object drag rise or fall by the same amount. Plan drags leave the other members' heights alone.
5. Alt held: `snapPosition` returns the rounded position and no guides, but flags are still computed.

## Rules and invariants

- Per axis the first helper that finds a target wins: edge, then guide, then grid. Vertical snapping is separate.
- Collision needs more than 0.5 mm of vertical overlap, and OBB separation uses a 0.5 mm epsilon.
- The index is built once per drag; each move queries only nearby cells. Do not scan all objects per move.
- Hidden objects are not indexed and are ignored by `collisionFlags`. Objects of a room's inactive design (`inActiveVariant`, see [rooms.md](rooms.md)) are left out of the drag entirely: no snap, stack, guide or collision target.
- Helper settings are per device, not per project. Alt never changes the stored toggles.
- A drag is one history entry (see [history.md](history.md)).

## Tests

- [objects.test.ts](../../packages/geometry/src/objects.test.ts) - "AabbGridIndex", "collision", "snapPosition".
- [objectDrag.test.ts](../../apps/web/src/plan2d/objectDrag.test.ts) - clearance of a mirrored object; the box of a leaning object; dragging for height (floor, stacking, groups).
- [components.test.tsx](../../apps/web/src/objects/components.test.tsx) - toolbar placement helpers.
- [helpers-off.spec.ts](../../e2e/helpers-off.spec.ts) - free move with helpers off; grid landing and Alt for one drag; toggles persist per device.

## Known gaps and decisions

- Left and right clearance have no UI (only front is editable), so those zones can only come from stored data.
- Clearance overlap is checked only against other objects, not walls or door swings.
- Surface snap does not snap to the ceiling, or to wall faces on the vertical axis.
- Arrow-key nudges bypass snapping and collision entirely.
- Swing collision uses a fixed 2100 mm height and ignores sliding doors and windows.
- Wall collision uses axis-aligned boxes of wall footprints, which is fine for orthogonal walls.
- For groups, members are flagged but the group id is not.
- Rotation has no snapping beyond the rotation step.
- A tilted or pivoted object is collided and snapped as its conservative box (see [objects.md](objects.md)); stacking uses its lowest and highest rotated points, so it may look bigger than it is.
