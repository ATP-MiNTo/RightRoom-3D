# Rooms

Status: Partial. PRD: [Room builder](../PRD.md#room-builder). Related: [walls.md](walls.md), [ceilings-and-bulkheads.md](ceilings-and-bulkheads.md), [objects.md](objects.md), [derived-state-and-workers.md](derived-state-and-workers.md).

## Purpose

Rooms are never drawn. They are the closed faces of the wall graph and are re-detected on every structural edit. A room keeps its id when its old walls overlap the new face (largest overlap wins, ties go to the lowest id). New rooms get the name "Room N" and one variant "Design A". A room that disappears is removed together with its variants, lights and the objects that belong to it (objects outside every room are kept), with their parts. Display and measurement use the room-side (inner) polygon.

Built: shared walls, dividing walls that split a room, typed inner lengths. Not built: a room rename UI, a variant UI, materials per room.

## Data model

- `Room {id, levelId, name, wallIds, variantIds, activeVariantId}` and `RoomVariant {id, roomId, name, floorMaterialId?, faceMaterials}` in [types.ts](../../packages/schema/src/types.ts). `floorMaterialId` and `faceMaterials` are never written.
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

- [reconcile.ts](../../apps/web/src/store/reconcile.ts) - `reconcile`, `roomsAtRisk`, `nextRoomName`, `removeRoom`.
- [derived.ts](../../apps/web/src/store/derived.ts) - `derive`.
- [actions.ts](../../apps/web/src/store/actions.ts) - `roomsOfWall`, `renameRoom` (no caller).

Web UI:

- [shapes.tsx](../../apps/web/src/plan2d/shapes.tsx) - `RoomFill`, `DimensionLabels`.
- [measure.tsx](../../apps/web/src/plan2d/tools/measure.tsx), [placement.tsx](../../apps/web/src/plan2d/tools/placement.tsx) - snap to inner corners.
- [select.tsx](../../apps/web/src/plan2d/tools/select.tsx) - a room click clears the selection and pans.
- [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx) - "Length in <room> (inner face)".
- [actions.ts](../../apps/web/src/objects/actions.ts) - `roomAt`, `reassignRooms`: which room an object belongs to.

Workers:

- [geometryCore.ts](../../apps/web/src/workers/geometryCore.ts) - `buildLevel` builds floors from room polygons.

## Key flows

1. Structural commit -> `reconcile`: `detectRooms(graphOf(p))` -> `matchRooms` against existing rooms -> `removeRoom` for rooms that vanished -> matched rooms get new `wallIds` -> new rooms get a new id, variant "Design A" and name "Room N" -> ceilings are clipped to room polygons and uncovered room area gets a 2700 mm section.
2. `derive` recomputes `detectRooms` and `innerRoom` when the level is dirty.
3. Wall delete -> `previewDeleteWalls` -> `roomsAtRisk` -> confirm text.
4. Object to room: `roomAt` does point-in-polygon on inner polygons and returns null outside every room; `reassignRooms` runs after moves and sets or deletes `roomId` and `variantId` on the moved object (and on its group, by the group's centre).

## Rules and invariants

- A room is a simple face. A face that uses a wall twice is rejected, and only faces with positive area are rooms.
- One room per face; the id is stable by overlap.
- The room key is the sorted wall ids joined by `|`.
- Each room has at least one variant, and `activeVariantId` is one of them.

## Tests

- [topology.test.ts](../../packages/geometry/src/topology.test.ts) - `detectRooms`, `matchRooms`.
- [innerPolygon.test.ts](../../packages/geometry/src/innerPolygon.test.ts) - inner polygons.
- [store.test.ts](../../apps/web/src/store/store.test.ts) - "rooms from drawn walls", "refills a room that grows".
- [room-shell.spec.ts](../../e2e/room-shell.spec.ts), [shared-wall.spec.ts](../../e2e/shared-wall.spec.ts), [l-ceiling.spec.ts](../../e2e/l-ceiling.spec.ts) - rooms in the full app.

## Known gaps and decisions

- No room rename UI: `renameRoom` has no caller.
- Only variant "Design A" is ever created. No add, switch or compare UI (PRD variants and compare are not built).
- An object outside every room belongs to no room (`roomId` is optional): it is not counted by `roomsAtRisk` and `removeRoom` never deletes it.
- Only outer faces are rooms. Islands and holes are not modelled.
- Rooms removed by a wall move or a thickness change vanish silently.
- Rooms are not selectable.
