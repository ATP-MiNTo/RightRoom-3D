# Rooms

Status: Partial. PRD: [Room builder](../PRD.md#room-builder). Related: [walls.md](walls.md), [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md), [objects.md](objects.md), [derived-state-and-workers.md](derived-state-and-workers.md).

## Purpose

Rooms are never drawn. They are the closed faces of the wall graph and are re-detected on every structural edit. A room keeps its id when its old walls overlap the new face (largest overlap wins, ties go to the lowest id). New rooms get the name "Room N" and one variant "Design A". A room that disappears is removed together with its variants, lights and the objects that belong to it (objects outside every room are kept), with their parts. Display and measurement use the room-side (inner) polygon.

Built: shared walls, dividing walls that split a room, typed inner lengths, selecting a room on the plan and renaming it, editing its ceiling height and steps from its panel, and giving it a floor material and a material for all its inner faces (see [materials.md](materials.md)). Not built: a variant UI.

## Data model

- `Room {id, levelId, name, wallIds, variantIds, activeVariantId}` and `RoomVariant {id, roomId, name, floorMaterialId?, faceMaterials}` in [types.ts](../../packages/schema/src/types.ts). `floorMaterialId` and `faceMaterials` are written by the material apply actions in [surfaceMaterials.ts](../../apps/web/src/store/surfaceMaterials.ts), always on the room's active variant. `faceMaterials` keys are `<wallId>:<left|right>` (`faceKey`), for faces that look into this room.
- `roomSchema`, `variantSchema` in [zod.ts](../../packages/schema/src/zod.ts).
- `DetectedRoom {wallIds, nodeIds, edges, area, key}` and `RoomMatch` in [rooms.ts](../../packages/geometry/src/rooms.ts).
- `RoomDerived {inner, edges, area}` in [derived.ts](../../apps/web/src/store/derived.ts), keyed by room id and filled only for rooms whose sorted wall-id key matches a detected face.

## Code map

Schema:

- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts), [integrity.ts](../../packages/schema/src/integrity.ts) - types; each room has at least one variant and `activeVariantId` is in `variantIds`.

Geometry:

- [halfEdge.ts](../../packages/geometry/src/halfEdge.ts) - `pruneDanglingWalls`, `traceFaces`.
- [rooms.ts](../../packages/geometry/src/rooms.ts) - `detectRooms`, `matchRooms`, `roomSidesByWall`.
- [innerPolygon.ts](../../packages/geometry/src/innerPolygon.ts) - `innerRoom`: the room-side polygon.
- [measure.ts](../../packages/geometry/src/measure.ts) - `innerLength`.

Web store:

- [reconcile.ts](../../apps/web/src/store/reconcile.ts) - `reconcile`, `roomsAtRisk`, `nextRoomName`, `removeRoom`, `pruneFaceMaterials` (drops face materials of walls that left a room).
- [derived.ts](../../apps/web/src/store/derived.ts) - `derive`.
- [actions.ts](../../apps/web/src/store/actions.ts) - `roomsOfWall`, `renameRoom`, which refuses an unknown id and an empty or blank name with a message, trims the name and commits nothing when it is unchanged.

Web UI:

- [shapes.tsx](../../apps/web/src/plan2d/shapes.tsx) - `RoomFill`, `DimensionLabels`.
- [measure.tsx](../../apps/web/src/plan2d/tools/measure.tsx), [placement.tsx](../../apps/web/src/plan2d/tools/placement.tsx) - snap to inner corners.
- [select.tsx](../../apps/web/src/plan2d/tools/select.tsx) - a room click selects the room on release; a drag past the threshold pans instead.
- [RoomPanel.tsx](../../apps/web/src/app/RoomPanel.tsx) - the Room panel: name field, the Floor material and "All walls of this room" `MaterialPicker`s (`RoomMaterials`), ceiling height, the Ceiling sections list with Draw on plan (see [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md)), and the read-only size. [roomSize.ts](../../apps/web/src/store/roomSize.ts) - `roomSize`: inner width, depth and floor area.
- [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx) - routes a room selection to `RoomPanel`, and shows "Length in <room> (inner face)" for a wall (or one "Length (centre line)" field in centre-line mode, see [walls.md](walls.md)).
- [actions.ts](../../apps/web/src/objects/actions.ts) - `roomAt`, `reassignRooms`: which room an object belongs to.

Workers:

- [geometryCore.ts](../../apps/web/src/workers/geometryCore.ts) - `buildLevel` builds floors from room polygons, one merged mesh per floor material (the room key links a detected room to its project room).

## Key flows

1. Structural commit -> `reconcile`: `detectRooms(graphOf(p))` -> `matchRooms` against existing rooms -> `removeRoom` for rooms that vanished -> matched rooms get new `wallIds` -> new rooms get a new id, variant "Design A" and name "Room N" -> ceilings are clipped to room polygons and uncovered room area gets a 2700 mm section.
2. `derive` recomputes `detectRooms` and `innerRoom` when the level is dirty.
3. Wall delete -> `previewDeleteWalls` -> `roomsAtRisk` -> confirm text.
4. Select a room: the select tool records the press on a room and selects it on release. Past 4 px of movement the gesture becomes a pan and the selection is cleared. `RoomPanel` edits the name through `renameRoom` and shows the size.
5. Object to room: `roomAt` does point-in-polygon on inner polygons and returns null outside every room; `reassignRooms` runs after moves and sets or deletes `roomId` and `variantId` on the moved object (and on its group, by the group's centre).

## Rules and invariants

- A room is a simple face. A face that uses a wall twice is rejected, and only faces with positive area are rooms.
- One room per face; the id is stable by overlap.
- The room key is the sorted wall ids joined by `|`.
- Each room has at least one variant, and `activeVariantId` is one of them.
- A room's size in the panel comes from its inner polygon (`derived.rooms[id].inner`): width and depth of its bounding box, and the floor area through `formatArea` (m², 2 decimals). It is read only. `RoomDerived.area` is the centre-line area and is not shown.
- A room's ceiling height is derived, not stored: the base height of its sections (see [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md)).
- A room has a non-empty name. Selecting, renaming and Escape do not change the walls; Delete with a room selected does nothing.

## Tests

- [topology.test.ts](../../packages/geometry/src/topology.test.ts) - `detectRooms`, `matchRooms`.
- [innerPolygon.test.ts](../../packages/geometry/src/innerPolygon.test.ts) - inner polygons.
- [store.test.ts](../../apps/web/src/store/store.test.ts) - "rooms from drawn walls", "refills a room that grows".
- [selectRoom.test.ts](../../apps/web/src/plan2d/tools/selectRoom.test.ts) - click selects, drag pans, Ctrl-click does nothing.
- [RoomPanel.test.tsx](../../apps/web/src/app/RoomPanel.test.tsx) - the panel's size, rename and the empty-panel hint. [shortcuts.test.ts](../../apps/web/src/app/shortcuts.test.ts) - Delete and Escape with a room selected. [index.test.ts](../../packages/units/src/index.test.ts) - `formatArea`.
- [room-select.spec.ts](../../e2e/room-select.spec.ts) - select, rename (project and grow labels), drag to pan, Delete keeps the walls, a scoped ceiling draw.
- Ceiling tests of the room panel are listed in [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md).
- Material tests: [surfaceMaterials.test.ts](../../apps/web/src/store/surfaceMaterials.test.ts) (floor, all walls, pruning when a divider splits a room) and [MaterialPicker.test.tsx](../../apps/web/src/app/MaterialPicker.test.tsx) (the room panel pickers); see [materials.md](materials.md).
- [room-shell.spec.ts](../../e2e/room-shell.spec.ts), [shared-wall.spec.ts](../../e2e/shared-wall.spec.ts), [l-ceiling.spec.ts](../../e2e/l-ceiling.spec.ts) - rooms in the full app.

## Known gaps and decisions

- Materials are stored on the active variant. With only "Design A" there is one set per room; per-variant materials arrive with the variant UI. A room's materials are lost with the room.
- Only variant "Design A" is ever created. No add, switch or compare UI (PRD variants and compare are not built).
- An object outside every room belongs to no room (`roomId` is optional): it is not counted by `roomsAtRisk` and `removeRoom` never deletes it.
- Only outer faces are rooms. Islands and holes are not modelled.
- Rooms removed by a wall move or a thickness change vanish silently.
- One room can be selected at a time: Ctrl-click on a room does nothing and there is no multi-select of rooms.
