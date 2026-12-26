# RightRoom-3D

Room planner for the browser: draw walls and ceilings in a 2D plan, see them live in 3D, and
furnish the room with parametric objects and imported GLB models. Projects are stored locally in
IndexedDB, with undo history that survives a reload.

The product and technical background is in [docs/PRD.md](docs/PRD.md) and
[docs/TECH_SPEC.md](docs/TECH_SPEC.md). The delivery order is in
[docs/milestones.md](docs/milestones.md).

## Requirements

- Node 22 (see `.nvmrc`)
- pnpm 10 (`corepack enable` picks up the version from `package.json`)

## Setup and run

```sh
pnpm install
pnpm dev          # Vite dev server for apps/web
```

One-command start: `bash scripts/dev-start.sh` (Git Bash, Linux, or macOS Terminal) or
`scripts\dev-start.cmd` (Windows) switches to main, pulls, installs, builds and starts the dev
server. On macOS you can also double-click `scripts/dev-start.command` in Finder. It aborts on the
first failure, so it will fail if a dirty working tree conflicts with the checkout or pull.

Production start, without git: `bash scripts/start.sh` (or `scripts\start.cmd` on Windows,
`scripts/start.command` in Finder) installs and builds only when the source changed and serves the
build at `http://127.0.0.1:4173`. Options: `--port N` and `--no-browser`. This is what
[HomeBase](https://github.com/ATP-MiNTo/Homebase) runs, through [homebase.json](homebase.json);
see [docs/features/start.md](docs/features/start.md).

## Desktop app

The same app as an installed program (Tauri 2), with an update button on Windows and macOS. It needs
Rust and the Tauri system libraries.

```sh
pnpm desktop:dev          # the window, on the Vite dev server
pnpm desktop:build        # installers in src-tauri/target/release/bundle
cd src-tauri && cargo test
```

The desktop app stores its projects apart from the browser; move them with a `.roomplan` file.
Setup of the signing key and releasing are in
[docs/features/desktop-app.md](docs/features/desktop-app.md).

## Version

The app version is in `VERSION` and the history in [CHANGELOG.md](CHANGELOG.md). After editing `VERSION`, run `pnpm version:sync` to update every `package.json` and the desktop crate. See [docs/features/versioning.md](docs/features/versioning.md).

## Checks

```sh
pnpm docs-check
pnpm version-check        # VERSION, package.json versions and CHANGELOG.md agree
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test                # unit and component tests
pnpm test:coverage       # same, with the coverage gate (90% lines on geometry, units, schema)
pnpm build               # production build, without the e2e test hooks
pnpm bundle-check        # fails if the entry chunk is above 800 kB gzipped or the build contains the test hooks
pnpm pwa-check           # manifest, icons and a service worker that precaches every build file
pnpm build:e2e           # rebuilds with the e2e test hooks enabled (Vite mode e2e)
pnpm pwa-check:e2e       # manifest and icons, and no service worker in the e2e build
pnpm e2e                 # Playwright, runs against `vite preview` of the build:e2e output (the offline
                         # spec builds and serves its own production copy on port 4174)
pnpm check               # everything above in CI order
```

The e2e suite needs a Chromium that Playwright can find. On a fresh machine run
`pnpm exec playwright install chromium --with-deps` once; elsewhere set
`PLAYWRIGHT_BROWSERS_PATH` to an existing install.

`pnpm build` is the release build and never contains the test hooks. `pnpm e2e` needs `pnpm build:e2e` first, because the specs use the hooks and `vite preview` serves `apps/web/dist`.

## Layout

| Path                 | Contents                                                       |
| -------------------- | -------------------------------------------------------------- |
| `apps/web`           | Vite + React app: plan view, 3D viewport, store, persistence   |
| `packages/schema`    | Project types, zod validation, migrations, integrity checks    |
| `packages/geometry`  | Pure geometry: rooms, wall solver, ceilings, meshes, collision |
| `packages/units`     | Integer millimetre helpers and length parsing                  |
| `e2e`                | Playwright specs for the milestone acceptance checks           |
| `src-tauri`          | Desktop shell and updater                                      |
| `services/converter` | Placeholder for the file converter                             |
