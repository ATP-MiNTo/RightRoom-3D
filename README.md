# RightRoom-3D

Room planner for the browser: draw walls and ceilings in a 2D plan, see them live in 3D, and
furnish the room with parametric objects and imported GLB models. Projects are stored locally in
IndexedDB, with undo history that survives a reload.

The product and technical background is in [docs/PRD.md](docs/PRD.md) and
[docs/TECH_SPEC.md](docs/TECH_SPEC.md).

## Requirements

- Node 22 (see `.nvmrc`)
- pnpm 10 (`corepack enable` picks up the version from `package.json`)

## Setup and run

```sh
pnpm install
pnpm dev          # Vite dev server for apps/web
```

## Checks

```sh
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test                # unit and component tests
pnpm test:coverage       # same, with the coverage gate (90% lines on geometry, units, schema)
pnpm build               # build with the e2e test hooks enabled
pnpm bundle-check        # fails if the entry chunk is above 800 kB gzipped
pnpm e2e                 # Playwright, runs against `vite preview` of that build
pnpm check               # everything above in CI order
```

The e2e suite needs a Chromium that Playwright can find. On a fresh machine run
`pnpm exec playwright install chromium --with-deps` once; elsewhere set
`PLAYWRIGHT_BROWSERS_PATH` to an existing install.

`pnpm build:app` makes a release build without the test hooks.

## Layout

| Path                 | Contents                                                       |
| -------------------- | -------------------------------------------------------------- |
| `apps/web`           | Vite + React app: plan view, 3D viewport, store, persistence   |
| `packages/schema`    | Project types, zod validation, migrations, integrity checks    |
| `packages/geometry`  | Pure geometry: rooms, wall solver, ceilings, meshes, collision |
| `packages/units`     | Integer millimetre helpers and length parsing                  |
| `e2e`                | Playwright specs for the milestone acceptance checks           |
| `services/converter` | Placeholder for the file converter                             |
