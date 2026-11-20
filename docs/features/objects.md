# Objects

Status: Built. PRD: [Objects](../PRD.md#objects). Related: [object-snapping.md](object-snapping.md), [library.md](library.md), [glb-import.md](glb-import.md), [rooms.md](rooms.md), [viewport-3d.md](viewport-3d.md), [plan-view.md](plan-view.md), [items-panel.md](items-panel.md), [performance.md](performance.md).

## Purpose

An object is a set of parts placed in a room, in the room's active design (see [rooms.md](rooms.md)): objects of the room's other designs are not drawn, listed, selectable or snapped to, except as the see-through ghost of compare mode. Its size is the union of its part boxes. Presets: Box, Cylinder, L-shape, Panel, Wedge (the PRD primitives), Cabinet (800 x 600 x 720 with carcass, two split doors, four legs and a top), Shelf, Column (300 x 2700) and Beam (200 x 200 x 3000). Typed W, D or H resizes each part through its per-axis rule. The parts tree lists parts with their extents, and a part inspector edits size, position and rules.

Objects can be swivelled (steps of 1, 15 or 90 degrees, or typed), tilted front to back, pivoted side to side, raised off the floor with an elevation, mirrored, duplicated (+100 mm in x), grouped (Ctrl+G) and ungrouped (Ctrl+Shift+G), aligned (multi-select, min, centre or max on x or z), locked, hidden, renamed, and given a front clearance. "Include in plan export" decides whether the object is drawn in the plan export (see [plan-view.md](plan-view.md)).

Differences from the PRD: no part add, delete or reorder; no box selection; clearance has no UI for back, left and right.

## Data model

- `SceneObject {id, name, roomId?, variantId?, kind, position, rotation, partIds, groupId?, childObjectIds?, mirrorX?, libraryItemId?, linkMode?, clearance?, includeInPlanExport, locked, hidden}` in [types.ts](../../packages/schema/src/types.ts). `kind` is furniture, column, beam or platform (platform is never created). `position` is the bottom centre; y is the base height. `clearance` is `{front, back, left, right}`.
- `PartShape` (box, cylinder, lshape, wedge, mesh), `AxisRule {mode: stretch|fixed, anchor: min|center|max}`, `Part {id, objectId, name, shape, position, rotation, materialId?, resize {x, y, z}, splitGroup?}`, `PartTemplate` in [types.ts](../../packages/schema/src/types.ts). `objectSchema` and `partSchema` in [zod.ts](../../packages/schema/src/zod.ts).
- Orientation uses the existing `rotation` (degrees): `rotation.y` is the swivel in [0, 360), `rotation.x` the tilt and `rotation.z` the pivot, both in [-90, 90]. The elevation is `position.y`, the height of the origin above the floor. `objectSchema` limits tilt and pivot to [-90, 90]; older documents hold 0 there and still parse. Groups keep rotation 0.
- Store: `project.objects`, `project.parts`; selection and `rotationStep` (default 15) in [uiStore.ts](../../apps/web/src/store/uiStore.ts).
- `Box1`, `Box3`, `PartIn`, `ResizeResult` in [resize.ts](../../packages/geometry/src/resize.ts).

## Code map

Schema:

- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts), [integrity.ts](../../packages/schema/src/integrity.ts) - object to room (an absent `roomId` is valid, an unknown one is an error), object to variant (an unknown variant, a variant without a room and a variant of another room are errors), part to object, child ids.

Geometry:

- [interiorPoint.ts](../../packages/geometry/src/interiorPoint.ts) - `interiorPoint`, `pointInPolygon`.
- [resize.ts](../../packages/geometry/src/resize.ts) - `resolveResize`, `resolveAxis`: stretch, fixed, split groups, warnings, clamping.

Web objects:

- [presets.ts](../../apps/web/src/objects/presets.ts) - blueprints, `PRESET_LABELS`, `newObjectFrom`, `instantiatePreset`.
- [actions.ts](../../apps/web/src/objects/actions.ts) - `addPreset`, `resizeObject`, `writeBoxes`, `updateObject`, `updatePart`, `deleteObjects`, `moveObjects`, `placeObjects`, `rotateObjects`, `setLean`, `setElevation`, `restOnFloor`, `lowestPoint`, `alignObjects`, `mirrorObject`, `duplicateObjects`, `groupObjects`, `ungroupObjects`, `roomAt`, `hasRooms`, `reassignRooms`.
- [flattenGroup.ts](../../packages/geometry/src/flattenGroup.ts) - `flattenGroup` (a group's members as one part list, for a library item) and `shapeExtent`, which `partBox` uses.
- [tiltedExtent.ts](../../packages/geometry/src/tiltedExtent.ts) - `tiltedExtent(size, tilt, pivot)`: the conservative plan box (centred, `w` x `d`) and height range (`lo`, `hi` above the origin) of a leaning object, from its eight rotated corners. Zero tilt and pivot return the size unchanged.
- [partFootprint.ts](../../packages/geometry/src/partFootprint.ts) - `partFootprint` and `shapeFootprint`: a circle for a cylinder, the L polygon for an L-shape, the bounding rectangle for everything else; also the source of the 3D L outline.
- [partBox.ts](../../apps/web/src/objects/partBox.ts) - `partBox`, `unionBox`, `objectSize` (`shapeExtent` comes from geometry), `fitShape` (an L-shape keeps its arm thicknesses when its bounding size changes; the cut is clamped to [1, size - 1]), `lArms`, `withLArm`.
- [selection.ts](../../apps/web/src/objects/selection.ts) - `expandToLeaves`, `clickTarget`, `canGroup`.
- [transform.ts](../../apps/web/src/objects/transform.ts) - yaw and rotation helpers, `alignAxis`, `extentOf` (size and rotation to `tiltedExtent`), `isLeaning`.
- [clearance.ts](../../apps/web/src/objects/clearance.ts) - `planClearance`: clearance box with mirroring.
- [defaultPlacement.ts](../../apps/web/src/objects/defaultPlacement.ts) - a point inside the first room: the bounding-box centre rounded to 10 mm when that is inside the inner polygon, else the middle of the widest scanline stretch through it (`interiorPoint` in [interiorPoint.ts](../../packages/geometry/src/interiorPoint.ts)).
- [ObjectInspector.tsx](../../apps/web/src/objects/ObjectInspector.tsx), [PartsTree.tsx](../../apps/web/src/objects/PartsTree.tsx), [MultiSelectPanel.tsx](../../apps/web/src/objects/MultiSelectPanel.tsx) - inspectors and the read-only parts tree. The object inspector shows the library fields (`LibraryActions`) for objects and groups. The object panel and the multi-selection panel have a `MaterialPicker` (whole object or all selected objects; a group applies to its members), and the part view has one for the single part. They call `setObjectMaterial` and `setPartMaterial` in [surfaceMaterials.ts](../../apps/web/src/store/surfaceMaterials.ts).

Web UI:

- [shapes.tsx](../../apps/web/src/plan2d/shapes.tsx) - `ObjectRect` (one footprint shape per part), `GroupOutline`. [hitTest.ts](../../apps/web/src/plan2d/hitTest.ts) - part drill-in. [select.tsx](../../apps/web/src/plan2d/tools/select.tsx) - double-click.
- [MoveObject3d.tsx](../../apps/web/src/viewport3d/MoveObject3d.tsx), [moveMath.ts](../../apps/web/src/viewport3d/moveMath.ts) - moving an armed object in the 3D view (see [viewport-3d.md](viewport-3d.md)).
- [ObjectMesh.tsx](../../apps/web/src/viewport3d/ObjectMesh.tsx), [partGeometry.ts](../../apps/web/src/viewport3d/partGeometry.ts), [objectTransform.ts](../../apps/web/src/viewport3d/objectTransform.ts) - 3D parts and mirror.
- [PropertiesPanel.tsx](../../apps/web/src/app/PropertiesPanel.tsx), [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx), [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) - routing, add-preset buttons, keys (Delete, Ctrl+G, Ctrl+D, R, arrow nudge 10 mm / Shift 100 mm).

## Key flows

1. Add preset: the toolbar's Object menu (`object-menu`), item `add-<preset>` -> `defaultPlacement` -> `addPreset` (needs at least one room, else the "Draw a room first" message; `roomAt` gives the room under the point, or none; a beam is forced to y = 2500) -> `instantiatePreset` -> `commit("Add <name>")` -> select.
2. Resize: `ObjectInspector` W/D/H -> `resizeObject` -> `resolveResize(part boxes, old size, new size)` -> warnings go to the message banner -> `commit("Resize object")` -> `writeBoxes` (`fitShape` per part, recentre part positions).
3. Part edit: `PartInspector` -> `updatePart` (locked check) for size (via `fitShape`), name, position and the rule editor. An L-shape part also has "Vertical arm width" (the arm running along the plan's vertical axis: `size.x - cut.x`) and "Horizontal arm depth" (`size.z - cut.y`). They go through `setLArm`, which writes `shape.cut` via `updatePart` and refuses a value under 1 mm or not less than the size on that axis with a message, like the other part fields.
4. Move and rotate: `moveObjects` and `rotateObjects` expand groups to leaves (`expandToLeaves`) and skip locked ones. `rotateObjects` changes the swivel only; multi-object rotation pivots about the leaves' centroid. `placeObjects` moves a group's members by the group's dx, dy and dz.
5. Group: `groupObjects` -> `canGroup` (at least 2 members, no groups, none already grouped, same room; objects with no room count as one "room", so they group with each other but not with roomed objects) -> a group object (no parts, `childObjectIds`); members get `groupId`. A group's inspector has the library fields, and "Save group as one library item" bakes the members into one item that places as a plain object (`makeGroupLibraryItem` and `flattenGroup`; upright members turned in quarter turns only, see [library.md](library.md)).
6. Duplicate: fresh part and object ids; copies keep `libraryItemId` and `linkMode`; `locked` is reset; groups duplicate their members.
7. Mirror: `mirrorObject` toggles `mirrorX` on the object only. 3D (`ObjectMesh`), plan clearance (`planClearance`) and part drill-in (`partAtPoint`) read it.
8. Lock: `updateObject` refuses position and rotation changes on locked objects; moves, rotates, resizes, part edits and deletes skip or refuse locked objects.
9. Hide: hidden objects are not drawn in 2D or 3D, and not indexed for snapping. Objects of a room's inactive design are treated the same way (`inActiveVariant` in [variants.ts](../../apps/web/src/store/variants.ts)), and are also left out of the Items panel and the lamp supports.
10. Delete: `deleteObjects` expands a group to its members and deletes only the unlocked ones; the group object itself is never deleted directly. Groups left with fewer than 2 members dissolve and the survivor loses its `groupId`. If nothing unlocked is left (including a group whose members are all locked) it returns false with the locked message and changes nothing.
11. Move in 3D: double-click an object in the 3D view to arm it, then drag it (see [viewport-3d.md](viewport-3d.md)); the plan drag controller does the work, so snapping, collisions and the single commit are the same as a drag on the plan.
12. Lean and elevation: the inspector's Swivel, Tilt, Pivot and Elevation fields. `setLean(id, 'x'|'z', deg)` refuses a value outside [-90, 90] with a message; `setElevation(id, mm)` needs a whole number of mm, at most 10000 mm, and at least 0 unless the object leans (a group moves its members by the same amount and refuses to put one below the floor). "Rest on floor" (`restOnFloor`) sets the elevation so the lowest rotated point is at 0, in one commit. The inspector shows "Part of this object is below the floor" while `lowestPoint` is under -0.5 mm.
13. Designs: `duplicateVariant` copies a design's objects with fresh object and part ids (groups keep their members through an id map) and `deleteVariant` deletes them with their parts; see [rooms.md](rooms.md).

## Rules and invariants

- Origin is the bottom centre of the footprint. Part positions are part centres in object-local space. Object size is the union of part boxes, rounded to whole mm.
- Minimum object size is 10 mm; part extents are at least 1 mm.
- Lamps are not objects. A floor or table lamp stands on top of the highest object whose footprint holds its point (`supportHeightAt`, which reads the objects' boxes); it does not follow the object when the object moves later. Selection kind `light` shares the Delete, arrow and R keys in `shortcuts.ts` (R turns a lamp of any kind); see [environment-lighting.md](environment-lighting.md). Objects now cast and receive shadows (`ObjectMesh`, `GlbPart`).
- Resize: stretch parts scale about the box; fixed parts keep their size and anchor, clamped if wider than the new extent; split-group members share the stretched span equally and keep their gaps; a split group with a fixed member falls back to a plain resize with a warning.
- An object in a room always carries that room's design in `variantId`: new and moved objects take the room's active design. An object whose point is outside every room has no `roomId` or `variantId` key (both deleted, never undefined). `roomAt` returns null there; there is no first-room fallback. `reassignRooms` sets the room when a moved object or group centre lands in a room and deletes it when it lands outside every room.
- Groups: one level only, plain members only, same room (or all without a room), at most one group per member. Groups have no parts and draw no footprint of their own.
- Mirror is object-level and never edits part data. A mirrored object leans the reflected way: 3D negates its pivot (`objectEuler`), so it is the reflection of the unmirrored one.
- A leaning object uses a conservative box for the plan: the eight corners of the union box rotated by tilt and pivot about the origin, with the yaw applied afterwards. That box drives the collision outline (`footprintOBB`), the drag half extents, the stacking height range and the double-click hit test. An upright object behaves exactly as before.
- All edits go through `commit`. A drag commits once, on release.

## Tests

- [actions.test.ts](../../apps/web/src/objects/actions.test.ts) - adding, resizing, edits, duplicate, groups, deleting groups with locked members, objects outside every room, default placement in an L-shaped room, rooms of moved objects, library items, a group saved as one library item.
- [flattenGroup.test.ts](../../packages/geometry/src/flattenGroup.test.ts) - the baked group's world bounds match its members'.
- [tiltedExtent.test.ts](../../packages/geometry/src/tiltedExtent.test.ts) - the leaning box. [object-lean.spec.ts](../../e2e/object-lean.spec.ts) - the rendered box follows tilt, pivot and elevation; rest on floor.
- [pure.test.ts](../../apps/web/src/objects/pure.test.ts) - presets, part boxes, transform helpers, `canGroup` with and without rooms.
- [schema.test.ts](../../packages/schema/src/schema.test.ts) - objects with and without `roomId` parse; integrity accepts a missing room and rejects an unknown one, and rejects an unknown variant, a variant without a room and a variant of another room.
- [variants.test.ts](../../apps/web/src/store/variants.test.ts), [variants.spec.ts](../../e2e/variants.spec.ts) - objects per design, duplicate and delete of a design, no snapping to another design; see [rooms.md](rooms.md).
- [components.test.tsx](../../apps/web/src/objects/components.test.tsx) - `PartsTree` and toolbar placement helpers.
- Part UVs: [partGeometry.test.ts](../../apps/web/src/viewport3d/partGeometry.test.ts) ("part UVs are metres").
- Materials: [surfaceMaterials.test.ts](../../apps/web/src/store/surfaceMaterials.test.ts) (object, part, group, locked, mesh), [MaterialPicker.test.tsx](../../apps/web/src/app/MaterialPicker.test.tsx) (object, part and multi-selection panels), [materials-apply.spec.ts](../../e2e/materials-apply.spec.ts).
- [interiorPoint.test.ts](../../packages/geometry/src/interiorPoint.test.ts) - bbox centre, L shapes in every orientation, degenerate input.
- [objects.test.ts](../../packages/geometry/src/objects.test.ts) - `resolveResize` (cabinet 80 to 120 cm and edge cases).
- [ObjectInspector.test.tsx](../../apps/web/src/objects/ObjectInspector.test.tsx), [pure.test.ts](../../apps/web/src/objects/pure.test.ts) - L-shape arm fields and "L-shape arms" (`fitShape` keeps the arms, `withLArm` ranges).
- [partFootprint.test.ts](../../packages/geometry/src/partFootprint.test.ts), [plan-footprints.spec.ts](../../e2e/plan-footprints.spec.ts) - the plan draws a cylinder as a circle and an L-shape as a polygon.
- [partGeometry.test.ts](../../apps/web/src/viewport3d/partGeometry.test.ts), [hitTest.test.ts](../../apps/web/src/plan2d/hitTest.test.ts).
- [cabinet-resize.spec.ts](../../e2e/cabinet-resize.spec.ts) - widening keeps legs 5 cm; resize undoes in one step.
- [sofa-import.spec.ts](../../e2e/sofa-import.spec.ts) - a resized and rotated imported sofa stays within its footprint.

## Known gaps and decisions

- Left and right clearance have no UI: the inspector sets only the front value (and writes back, left and right as 0). All four sides are stored and drawn.
- `includeInPlanExport` is read only by the plan export (`exportedObjects` in [exportPlan.ts](../../apps/web/src/plan2d/exportPlan.ts)); the plan and 3D views ignore it. A group member is drawn by its own flag.
- In 3D, the parts of a plain (unselected, not dragged, not mirrored) object are drawn by shared batches, one per look, instead of one mesh per part; the picture is the same. See [viewport-3d.md](viewport-3d.md) and [performance.md](performance.md).
- Part rotation is stored and applied in 3D, but `partBox` ignores it, so sizes, resize, drill-in and clearance ignore it.
- Kind "platform" is never created. Column and beam sizes and the beam height (2500) are fixed numbers, not the ceiling height.
- `Part.materialId` is the part's library material (see [materials.md](materials.md)); the 3D view draws its colour and roughness, or its textures for a photo material. `partGeometry` gives every parametric shape metre-based UVs (1 UV unit = 1 m, as on walls and floors): box faces span their real width and height, a cylinder side spans its circumference by its height and its caps their diameter, and the extruded L-shape and wedge already used metres. A calibrated texture therefore tiles at its real size on objects too. Applying to an object sets it on every part in one commit ("Set object material"), skips locked objects, and leaves imported mesh parts alone: they keep their embedded materials. The plan view ignores materials. A library copy keeps `materialId` through `PartTemplate`, so it refers to the global library by id.
- No part add, delete or reorder; the parts tree is read-only.
- Groups have no W/D/H inspector and no rotation pivot of their own; they have no tilt or pivot, only swivel and elevation.
- The plan still draws each part's upright footprint; only collision, snapping and hit testing use the larger leaning box, which is conservative (centred on the origin, sized for the worst corner).
- No delete confirmation. Object sizes are not limited to the room.
