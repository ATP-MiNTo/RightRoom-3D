# Wall snapping

Status: Built. PRD: [Room builder](../PRD.md#room-builder). Related: [walls.md](walls.md), [plan-view.md](plan-view.md), [object-snapping.md](object-snapping.md), [derived-state-and-workers.md](derived-state-and-workers.md), [units-and-length-input.md](units-and-length-input.md).

## Purpose

While the wall tool is active, the pointer snaps to useful places and the plan shows what it snapped to. In priority order:

1. A wall node (corner). Marker: a ring.
2. A wall midpoint. Marker: a diamond.
3. The crossing of two alignment guides, one vertical and one horizontal, through existing nodes. Marker: a cross.
4. A single alignment guide through an existing node, drawn as a line.
5. A point on a wall's centre line. Marker: a small dot. The label shows a tape-measure distance from the nearer wall end (the "reference corner"), measured from that corner's inner face, such as "35 cm from corner".
6. The grid (`planGrid`), or whole millimetres when the grid is off. No marker.

After the first click, the point also stays on the horizontal or vertical line through the chain start, and a label next to the pointer shows the wall's inner-face length, so it matches what typing the same number produces. Hovering a wall (before or during a chain) shows a length input. Typing a distance and pressing Enter places the point on that wall at that distance from the reference corner: it becomes the chain start, or ends the current wall. Holding Alt skips every snap except grid rounding, and keeps the drawing axis.

Capture radii are in screen pixels, converted to mm with the current zoom, so snapping feels the same at every zoom. The old fixed 100 mm radius is gone for walls.

Differences from the PRD: none known.

## Data model

- `WallSnapResult {point, kind, targetId?, referenceNodeId?, distanceMm?, alongWall?, guides}`, `WallSnapKind`, `WallSnapOptions {radiusMm, gridStep, start, alt, guidesOn}` and `WallSnapIndex` in [wallSnap.ts](../../packages/geometry/src/wallSnap.ts). `Guide` comes from [snap.ts](../../packages/geometry/src/snap.ts).
- `WallSnapIndex` holds the graph it was built from, three `AabbGridIndex` instances (nodes, midpoints, wall segments), the incident-walls map, and the sorted unique node x and y values with the extent of the nodes on each. It is not persisted.
- `Derived.wallSnap` in [derived.ts](../../apps/web/src/store/derived.ts) holds the current index. `emptyDerived` builds one from an empty graph.
- `WallToolState {start, cursor, alt, snap, typed, error, set}` in the `useWallTool` store in [wall.tsx](../../apps/web/src/plan2d/tools/wall.tsx). `snap` is the last `WallSnapResult`, or null while the tool is idle.
- Settings it reads: `planGrid` and `helpers.alignGuides` in [uiStore.ts](../../apps/web/src/store/uiStore.ts). The grid step is `planGrid` here, not the object helper `gridSnap`.

## Code map

Geometry:

- [wallSnap.ts](../../packages/geometry/src/wallSnap.ts) - `buildWallSnapIndex`, `snapWallPoint`, `pointAtWallDistance`, `touchesWalls`. Internal helpers: `nearestWallHit`, `snapGuides`, `perpendicularHalf`. Exported from [index.ts](../../packages/geometry/src/index.ts).
- [aabbIndex.ts](../../packages/geometry/src/aabbIndex.ts) - `AabbGridIndex`, the spatial index behind every lookup.
- [constants.ts](../../packages/geometry/src/constants.ts) - `MIN_WALL_LENGTH` (10 mm), used for end zones.

Web store:

- [derived.ts](../../apps/web/src/store/derived.ts) - `derive` rebuilds `wallSnap` only when the graph object changed.

Web UI:

- [wall.tsx](../../apps/web/src/plan2d/tools/wall.tsx) - `wallTool`, `useWallTool`, `computeSnap` (pixel radii to mm), `refreshSnap`, `place`, `commitTypedLength`, `Marker`, `Overlay`.
- [snapping.ts](../../apps/web/src/plan2d/snapping.ts) - only `axisDirection` is still used by the wall tool. The rest serves other tools; see [plan-view.md](plan-view.md).
- [styles.css](../../apps/web/src/styles.css) - `snap-marker*`, `guide`, `dim-label` and `wall-input` classes.
- [testHooks.ts](../../apps/web/src/app/testHooks.ts) - `getWallSnap`.

## Key flows

1. Pointer move: `wallTool.move` stores the cursor and Alt state, then `refreshSnap` calls `computeSnap`, which converts the pixel radii by the plan scale and calls `snapWallPoint` with `derived.wallSnap`, `planGrid`, the chain start, Alt and `helpers.alignGuides`. The result is stored in `useWallTool.snap`, and `Overlay` draws the guides, preview line, marker and label from it.
2. `snapWallPoint`: picks the drawing axis from the chain start (the dominant of dx and dy), then tries node, midpoint, guides, wall point and grid in order. Candidates that would lie off the drawing line or be shorter than `MIN_WALL_LENGTH` from the start are rejected (`usable`). A point within `MIN_WALL_LENGTH` of a wall end is handed to that end's node.
3. Click: `wallTool.down` recomputes the snap and uses its point. The first click sets `start`. Later clicks call `place`.
4. `place`: `touchesWalls` checks whether the end lies on a node or a wall centre line, then `drawWall` commits (see [walls.md](walls.md); `nodeAt` reuses a node or splits a wall, giving a T-joint). The chain ends if the end touched existing geometry, otherwise it continues from the end.
5. Typed distance on a wall: Enter in the input runs `commitTypedLength`. If the snap is a `wall` point with `alongWall`, `pointAtWallDistance` returns the centre-line point at `distance + perpendicularHalf` from the reference node. With a chain start it calls `place`; without one it sets the chain start. A null result shows "That distance is outside the wall".
6. Typed length otherwise: with a chain start, the length is an inner-face length, so `place` is called with `len + thickness` along `axisDirection`.
7. Index lifetime: `derive` calls `buildWallSnapIndex` only when `prev.wallSnap.graph` is not the current graph (`graphOf` memoises per map identity), so openings, ceilings and object edits keep the same index. Undo, redo and load rebuild it through the same check.
8. Escape or right-click clears the chain start (`refreshSnap` recomputes the hover snap). `cancel` (tool switch) also clears `snap`.

## Rules and invariants

- Every lookup goes through the index, so cost does not grow with the number of walls.
- Snap radii are screen pixels (`RADIUS_PX` in `wall.tsx`): node 14, midpoint 12, guide intersection 10, guide 6, wall 12. Do not replace them with mm values.
- With a chain start, the result is always exactly on the horizontal or vertical line through it. Walls stay orthogonal.
- Priority is fixed: node, midpoint, guide intersection, guide, wall point, grid. Alt skips all but grid rounding.
- A wall's own line is not offered as an alignment guide while the pointer is on that wall.
- The distance label measures from the inner face of the perpendicular wall at the reference corner when one meets it, and from the centre line otherwise. A wall that runs straight through the corner does not count.
- Typed wall lengths are inner-face lengths. The length label shows `length - thickness` for the same reason.
- When a drawing line crosses a wall, the point is fixed at the crossing (`alongWall` is false) and a typed distance is not offered; typing then means an axis length.
- The snap result carries the geometry only. The plan draws it; nothing about snapping is stored in the project.

## Tests

- [wallSnap.test.ts](../../packages/geometry/src/wallSnap.test.ts) - priority, points on a wall, pixel radii, Alt, chain start, equality with a full scan, index rebuilds, `pointAtWallDistance`, `touchesWalls`.
- [wall.test.tsx](../../apps/web/src/plan2d/tools/wall.test.tsx) - overlay markers and labels, Alt, guides helper off, input placement at any zoom, typed distance on a wall, typed axis lengths.
- [store.test.ts](../../apps/web/src/store/store.test.ts) - "wall snap index" (rebuild and reuse), and the T-joint split at a midpoint.
- [wall-snapping.spec.ts](../../e2e/wall-snapping.spec.ts) - reuse of a corner, T-joint at a midpoint, typed distance on a wall, Alt near a corner. Reads the snap through the `getWallSnap` hook.
- [shared-wall.spec.ts](../../e2e/shared-wall.spec.ts) - holds Alt so the divider stays off the midpoint.

## Known gaps and decisions

- Snap state follows pointer events only. Pressing or releasing Alt without moving the mouse does not refresh the marker.
- `snapPlanPoint`, `nearestNode`, `nearestOnWall` and the 100 mm radii in [snapping.ts](../../apps/web/src/plan2d/snapping.ts) are still used by the opening, column, beam and ceiling tools, so those tools do not get the new snapping. `axisLock` is no longer used by any tool and only its test remains.
- The grid step comes from `planGrid`, while alignment guides follow the object helper `helpers.alignGuides`. There is one toggle for guides in both tools.
- Guides come from existing nodes only, not from the chain start or other pending points.
- The Alt hint in the footer ("Alt while dragging turns helpers off") does not mention the wall tool.
