# Start and HomeBase

Status: Built. PRD: [Data, storage and architecture](../PRD.md#data-storage-and-architecture). Related: [offline-install.md](offline-install.md), [versioning.md](versioning.md), [testing.md](testing.md).

## Purpose

Starts the built app with one command, and lets [HomeBase](https://github.com/ATP-MiNTo/Homebase)
list, update and start it. The start scripts install and build only when the source changed, then
serve the production build on `127.0.0.1`. Unlike the dev start scripts they never run git:
HomeBase fetches and updates the clone itself.

## Data model

- [homebase.json](../../homebase.json) - HomeBase app protocol 1: id `rightroom` (the app opens at
  `http://rightroom.localhost:4300` through HomeBase), branch `main`, the start command for
  macOS and Linux and for Windows, health path `/`, and the minimum Node and pnpm. Never change the
  id: the address, and with it the browser's IndexedDB projects, change with it.
- `.start-cache/source-hash` - SHA-256 of `apps/web`, `packages` and the root `package.json`,
  `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `VERSION` and `.nvmrc` at the last build. Gitignored.
- Options: `--port N` (default 4173) and `--no-browser`.
- HomeBase sets `HOMEBASE=1` and `HOMEBASE_URL`; the app does not need either.

## Code map

- [start.mjs](../../scripts/start.mjs) - `parseArgs`, the source hash, `pnpm install
  --frozen-lockfile` and `pnpm build` when it changed, then Vite's own `vite.js preview` run by
  the same Node, from `apps/web`.
- [start.sh](../../scripts/start.sh), [start.command](../../scripts/start.command),
  [start.cmd](../../scripts/start.cmd) - check that Node is installed and run `start.mjs` with the
  same arguments.

## Key flows

1. HomeBase (or the owner) runs `bash scripts/start.sh --port N --no-browser`, or
   `cmd /c scripts\start.cmd ...` on Windows, from the repo root.
2. `start.mjs` checks the options, Node against `.nvmrc` and that pnpm runs.
3. When the source hash differs from `.start-cache/source-hash` or `apps/web/dist/index.html` is
   missing: `pnpm install --frozen-lockfile`, `pnpm build`, then store the hash.
4. `vite preview --host 127.0.0.1 --port N --strictPort`, plus `--open` without `--no-browser`.
   HomeBase's proxy sends `Host: 127.0.0.1:N`, which Vite allows.
5. SIGINT or SIGTERM is passed to the preview server, and the script exits with its code.

## Rules and invariants

- Bind `127.0.0.1` only, on the given port; a busy port fails (`--strictPort`).
- No git, no prompts. Every failure exits non-zero with the reason on stderr.
- No shell for Node or Vite. pnpm runs through `npm_execpath` when started by `pnpm`; otherwise
  as `pnpm`, which on Windows is `cmd.exe /d /s /c pnpm` with fixed arguments.
- The served build is the production build, with its service worker
  ([offline-install.md](offline-install.md)), never the e2e build.

## Tests

- [start.test.mjs](../../scripts/start.test.mjs) - `parseArgs`: defaults, the HomeBase options,
  bad ports and unknown options.

## Known gaps and decisions

- The build step and the preview server are not covered by an automated test; check them by hand
  with `bash scripts/start.sh` after changing the build.
- The dev start scripts stay as they are for development: they switch to `main`, pull and run the
  dev server.
