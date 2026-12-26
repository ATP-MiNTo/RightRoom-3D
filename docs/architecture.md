# Architecture

This is the source of truth for cross-cutting rules and for the list of feature docs. Product
background is in [PRD.md](PRD.md) and [TECH_SPEC.md](TECH_SPEC.md). Those describe what we want; the
docs here describe what the code does today. When they differ, the feature doc says so. The
delivery order is in [milestones.md](milestones.md).

## System overview

A pnpm monorepo. Everything runs in the web page, in a browser or in the desktop app; there is no
backend.

- `packages/schema` - types, zod schemas, defaults, migrations, integrity checks.
- `packages/geometry` - pure geometry: wall graph, rooms, footprints, meshes, ceilings, resize,
  snapping, collision. No UI, no storage, no three.js.
- `packages/units` - integer millimetre helpers, length parsing and formatting.
- `packages/calibration` - pure pixel math for texture calibration on RGBA buffers (homography, flatten, neutral light, even out, hue, seamless, relief). No DOM, canvas, three.js or storage.
- `apps/web` - the app: `store/` (Zustand + Immer), `persistence/` (Dexie), `plan2d/` (SVG plan),
  `viewport3d/` (react-three-fiber), `objects/`, `materials/` (photo upload and the calibration popup),
  `workers/` (geometry, calibration and shadow stand-ins), `app/` (shell, toolbar, panels).
- `e2e` - Playwright specs. `scripts/` - bundle gate, PWA build check, docs check, icon rasteriser, the dev start scripts (`dev-start.sh`, `dev-start.command`, `dev-start.cmd`) and the production start scripts that HomeBase runs (`start.sh`, `start.command`, `start.cmd`, `start.mjs`; see [features/start.md](features/start.md)).
- `src-tauri` - the Tauri desktop shell around the built web app, with the updater (see
  [desktop-app.md](features/desktop-app.md)).
- `services/converter` - placeholder for the phase 2 converter. No code.

### Data flow

Every project change takes the same path:

1. A UI handler (plan tool, panel field, shortcut) calls an action function.
2. The action calls `commit(label, recipe, { structural })` in the project store.
3. If `structural`, `reconcile` runs inside the same Immer recipe: rooms are re-detected and keep
   their ids, ceilings are clipped to rooms, orphaned data is removed.
4. `computeDirty` turns the Immer patches into a set of dirty walls, level and ceilings.
5. `derive` recomputes wall footprints, room polygons and room sides for the dirty part only.
6. The geometry client sends the dirty walls (and the level if flagged) to the geometry worker.
7. The worker builds meshes and transfers typed arrays back; three.js meshes swap their buffers.
8. In parallel, the autosave subscription writes the project and the new history rows to
   IndexedDB 500 ms after the last change.

```text
 UI event --> action --> commit(label, recipe, {structural})
                              |
                 Immer patches + inverse patches
                  |                     |                    |
            reconcile (rooms,      history entry         journal
            ceilings) if structural   (undo/redo)            |
                  |                                     autosave
              computeDirty                            (IndexedDB, 500 ms)
                  |
               derive (footprints, rooms)  -->  plan2d (SVG) re-renders
                  |
         geometry client --> worker (buildScene) --> mesh cache --> viewport3d
```

Drags (object moves) do not commit while the pointer moves. They write previews to the drag store,
which the plan and the 3D view read, and commit once on release.

## Units and coordinates

- Every stored length is an integer in millimetres (`Mm`). Round at commit time, not inside solver
  loops. Convert for display with `formatLength`; parse typed input with `parseLength`.
- Convert to metres only at the three.js boundary (`toMetres`).
- Plan points are `Vec2` in mm with y down. World position is `(x, 0, y)`.
- Object `Vec3` uses y for height. Yaw follows three.js `rotation.y`. The plan draws objects with
  `rotate(-yaw)` because SVG y points down.
- An object's origin is the bottom centre of its footprint (y is the base height). Part positions
  are part centres in object-local space.
- Wall thickness is even and at least 20 mm. The wall's stored reference is its centre line. A thickness change can keep one face fixed (the wall's Grow side) by shifting the line; see [walls.md](features/walls.md).

See [units-and-length-input.md](features/units-and-length-input.md).

## Commit and history rules

- All project mutations go through `commit`. `revertEntry` and `restoreTo` (which record an entry
  through the same `recordPatches` tail as `commit`), undo, redo and `jumpTo` (all through `jump`) and
  `loadProject` are the only other writers. Never assign into `project` directly.
- A recipe that changes nothing is not recorded. Each recorded commit is one linear history entry
  holding forward and inverse patches. A commit after an undo drops the redo branch. The log is
  capped at 5,000 entries.
- Undo, redo and `jumpTo` apply stored patches. They do not add entries. A jump is one `set` and reports
  `change.kind` as `undo` or `redo`. Revert and Restore apply stored patches too, but record them as a
  new entry, report `commit` and drop the redo branch.
- To remove an optional field, `delete` it. Never set it to `undefined`.
- `structural: true` is for edits that can change rooms or ceilings (drawing, moving or deleting
  walls, thickness, new ceiling sections). Opening, object and trim edits are not structural.
- Use per-entity selectors (`store/selectors.ts`) so a change re-renders only the affected
  component.

See [history.md](features/history.md) and [derived-state-and-workers.md](features/derived-state-and-workers.md).

## Package boundaries

`packages/*` must not import react, three, dexie or zustand, and must not use `window`, `document`,
`localStorage` or `indexedDB`. ESLint enforces this in `eslint.config.js`. Internal packages are
consumed as TypeScript source. `packages/geometry` depends on schema types, units and earcut only.
`packages/schema` imports immer types because `HistoryEntry` carries patches.

## Persistence boundary

- Projects, history rows, library items, materials, assets and small meta values live in one IndexedDB
  database through Dexie. Only `apps/web/src/persistence` talks to it.
- Batch reads and writes in one transaction. No per-item loops against the database.
- Validate with zod on every read and on import. There is no validation on write.
- Helper toggles (placement snapping), pane sizes and the colour theme choice (see
  [app-theme.md](features/app-theme.md)) live in `localStorage` as per-device settings, not in the
  project. `localStorage` is reached only through
  [localPrefs.ts](../apps/web/src/persistence/localPrefs.ts) (`readLocal`, `writeLocal`), for per-device
  UI preferences.

See [projects-and-persistence.md](features/projects-and-persistence.md).

## Testing layers

- Unit tests for `geometry`, `units`, `schema` and `calibration`, with a 90% line coverage gate.
- Component tests with Testing Library for key UI. Web code is not in the coverage gate.
- Playwright e2e for acceptance checks. Test hooks exist only in builds made with `pnpm build:e2e` (Vite mode `e2e`).
- `pnpm check` runs paths-check, docs-check, typecheck, lint, format check, coverage tests, build, bundle check,
  PWA check, the e2e build with its PWA check, and e2e.
- Only the production build has a service worker (see
  [offline-install.md](features/offline-install.md)); the dev server and the e2e build have none.

See [testing.md](features/testing.md).

## Feature docs

Each feature has one doc in `docs/features/`. This table is the index. `scripts/check-docs.mjs`
fails CI if a doc is missing from it, or a row points to a file that does not exist. Status values
are Built, Partial and Not built. How to write and update a doc is in
[features/README.md](features/README.md).

| Feature                   | Doc                                                                   | Status  | One line                                                                                 |
| ------------------------- | --------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------- |
| Projects and persistence  | [projects-and-persistence.md](features/projects-and-persistence.md)   | Partial | IndexedDB projects, autosave, projects dialog, `.roomplan` zip export and import, storage usage and backup reminder. |
| History                   | [history.md](features/history.md)                                     | Partial | Linear undo/redo journal that survives reloads, a jump menu, and a log with Revert and Restore. |
| Units and length input    | [units-and-length-input.md](features/units-and-length-input.md)       | Built   | Integer mm storage, cm display, typed length parsing.                                    |
| Walls                     | [walls.md](features/walls.md)                                         | Built   | Orthogonal wall graph, drawing, inner length, thickness, grow side, trim, delete.                   |
| Rooms                     | [rooms.md](features/rooms.md)                                         | Partial | Rooms detected from the wall graph with stable ids, selectable and renamable, with design variants and compare mode. |
| Openings                  | [openings.md](features/openings.md)                                   | Partial | Doors and windows with per-kind settings, symbols, 3D shapes, gaps and floor swing areas.|
| Ceilings and bulkheads    | [ceilings-and-bulkheads.md](features/ceilings-and-bulkheads.md)       | Partial | Flat rectangular sections with bulkheads between heights, edited per room from its panel. |
| Wall snapping             | [wall-snapping.md](features/wall-snapping.md)                         | Built   | Wall drawing snaps to corners, midpoints, guides and wall points, with a distance label. |
| Plan view                 | [plan-view.md](features/plan-view.md)                                 | Built   | SVG plan, view transform, tools, selection, measure, wall-drawing snap, PNG and PDF plan export. |
| Objects                   | [objects.md](features/objects.md)                                     | Built   | Parametric parts, presets, resize rules, mirror, groups, lock, hide, clearance.          |
| Object snapping           | [object-snapping.md](features/object-snapping.md)                     | Built   | Drag-time helpers: surface, edge, guides, grid, collision, clearance.                    |
| Items panel               | [items-panel.md](features/items-panel.md)                             | Built   | Properties and Items tabs; every object as a row, with range selection.                 |
| Library                   | [library.md](features/library.md)                                     | Partial | Custom items shared across projects, linked or detached copies; tags, search, thumbnails, rename, delete, groups as items. |
| Materials                 | [materials.md](features/materials.md)                                 | Built   | Global material library: colour fills and calibrated photo materials (upload, calibration popup, real-scale textures), applied to wall faces, floors, ceiling sections, objects and parts. WebP textures, no KTX2 yet. |
| GLB import                | [glb-import.md](features/glb-import.md)                               | Partial | Embedded GLB with typed real size. No simplify.                                          |
| 3D maker                  | [maker.md](features/maker.md)                                         | Built   | Boxes, cylinders and spheres with subtract, baked to a GLB library item.                |
| 3D viewport               | [viewport-3d.md](features/viewport-3d.md)                             | Partial | Orbit, top-down and walk views of walls, floors, ceilings and objects with library colours and real-scale textures; PNG screenshot. |
| Environment lighting      | [environment-lighting.md](features/environment-lighting.md)           | Partial | Lamps, Environment light switch, sun, moon and window sky light from the site, moods, quality levels 1 to 5 with screen-space ambient occlusion from level 3, screen-space reflections at 4 and 5, an adaptive frame guard and a first-load device check. No window source entities. |
| Derived state and workers | [derived-state-and-workers.md](features/derived-state-and-workers.md) | Built   | Dirty tracking, derive, the geometry worker pipeline and the calibration worker.         |
| Layout                    | [layout.md](features/layout.md)                                       | Built   | Default, Full screen, Split and Overlay modes; floating Properties. Stored per device. |
| Property hints            | [property-hints.md](features/property-hints.md)                       | Built   | Circled "i" beside property labels explains each in one sentence.               |
| App theme                 | [app-theme.md](features/app-theme.md)                                 | Built   | Light, Dark or Auto colour theme; the 3D background follows it, the lights do not. |
| App shell                 | [app-shell.md](features/app-shell.md)                                 | Built   | Toolbar, panels, shortcuts, save status, fixed layout.                                   |
| Versioning                | [versioning.md](features/versioning.md)                               | Built   | VERSION file, changelog, version line in the app, version check. |
| Performance               | [performance.md](features/performance.md)                             | Partial | Reference project, performance hooks and spec, batched object parts and cached shadow maps; budgets measured on software GL only. |
| Testing                   | [testing.md](features/testing.md)                                     | Built   | Unit, component and e2e layers, test hooks, CI, bundle gate.                             |
| Offline install           | [offline-install.md](features/offline-install.md)                     | Built   | Web manifest, icons and a Workbox service worker: installable, works offline after the first load, update notice with Reload. |
| Start and HomeBase        | [start.md](features/start.md)                                         | Built   | Production start scripts that build only on change and serve the build; `homebase.json` for HomeBase. |
| Desktop app               | [desktop-app.md](features/desktop-app.md)                             | Built   | Tauri app for Windows, macOS and Linux: window, exports to Downloads, CSP, releases.     |
| Updates                   | [updates.md](features/updates.md)                                     | Built   | Desktop update button: daily check, release notes, download, install now or next start.  |

Not built yet, with no doc until work starts: window light
sources, KTX2 texture compression, and
the phase 2 converter.
