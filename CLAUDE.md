# RightRoom-3D

A browser room planner: a 2D plan of walls and ceilings drives a live 3D view, and rooms are
furnished with parametric objects and GLB models. Background: [docs/PRD.md](docs/PRD.md) and
[docs/TECH_SPEC.md](docs/TECH_SPEC.md).

## Repo map

- `apps/web` - Vite, React 19, react-three-fiber. `store/` (Zustand + Immer), `persistence/`
  (Dexie), `plan2d/`, `viewport3d/`, `objects/`, `materials/`, `workers/`, `app/`.
- `packages/schema` - types, zod schemas, migrations, integrity checks.
- `packages/geometry` - pure geometry, no UI or storage.
- `packages/units` - integer mm helpers and length parsing.
- `packages/calibration` - pure pixel math for texture calibration (no DOM or canvas).
- `e2e` - Playwright specs. `scripts/check-bundle.mjs` - bundle size gate.
  `scripts/check-docs.mjs` - docs drift check.
- `docs` - PRD, tech spec, `architecture.md` and one doc per feature in `docs/features/`.
- `services/converter` - placeholder.

## Feature docs

- `docs/features/<feature>.md` is the single source of truth for each feature, and
  `docs/architecture.md` is the source of truth for cross-cutting rules and the feature index.
- Before starting a task, read the feature docs it touches, and follow them.
- Any change that adds, changes or removes a feature's behaviour, data, flows, files or tests
  updates that feature's doc in the same PR.
- A new feature adds a new doc from the template in `docs/features/README.md`, plus a row in the
  `docs/architecture.md` index.
- The PR's Change list links every feature doc it updated.
- When code and doc disagree, fix the one that is wrong in the same PR. Never leave them diverged.

## Commands

```sh
pnpm install
pnpm dev
pnpm check      # docs-check, typecheck, lint, format:check, test:coverage, build, bundle-check, build:e2e, e2e
pnpm e2e        # needs `pnpm build:e2e` first (preview serves apps/web/dist)
```

Run Playwright with the browsers already on the machine; do not run `playwright install` locally.

## Units

Every stored length is an integer in millimetres. Convert for display only in the UI, through
`formatLength`, and parse typed input with `parseLength`. Convert to metres only at the three.js
boundary. Round at commit time, not inside solver loops.

## Coordinates

- Plan points are `Vec2` in mm with y pointing down; world position is `(x, 0, y)`.
- Object `Vec3` uses y for height. Yaw follows three.js `rotation.y`.
- An object's origin is the bottom centre of its footprint; part positions are part centres in
  object-local space.

## State

- All project mutations go through `commit(label, recipe, { structural })` in the project store.
  Never assign into `project` directly.
- To remove an optional field, `delete` it; never set it to `undefined`.
- Use per-entity selectors so a change re-renders only the affected component.
- Drags use the drag store and commit once on release.

## Geometry

- Typed wall lengths are inner-face lengths.
- Walls are orthogonal with even thickness; rooms are detected from the wall graph and keep their
  ids across edits.
- Rebuild only dirty walls. Query the spatial index instead of scanning all objects.

## Package boundaries

`packages/*` must not import react, three, dexie or zustand, and must not use `window` or
`document` (enforced by ESLint). Internal packages are consumed as TypeScript source.

## IndexedDB

Batch reads and writes in one transaction. No per-item loops against the database. Validate with
zod on every read and on import.

## Testing

Unit tests for `geometry`, `units`, `schema` and `calibration` (coverage gate 90% lines). Component tests for key
UI with Testing Library. Playwright e2e for the acceptance checks; test hooks exist only when built
with `pnpm build:e2e` (Vite mode `e2e`).

## Commits and pull requests

- Conventional Commits (`feat:`, `fix:`, `test:`, `chore:`, `docs:`).
- Branch names look like `feat/room-shell-and-objects`.
- The pull request body has three headings: Overview, Change, Note.
