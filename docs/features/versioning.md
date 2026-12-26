# Versioning

Status: Built. PRD: [Overview](../PRD.md#overview). Related: [app-shell.md](app-shell.md), [projects-and-persistence.md](projects-and-persistence.md), [testing.md](testing.md).

## Purpose

One app version, kept in one file, shown in the app and recorded in a changelog. The scheme is semver: `0.x` until every item of the current milestone is done, then `1.0.0`. A feature batch raises the minor number, a fix-only release raises the patch number.

## Data model

- [VERSION](../../VERSION) - one line, `X.Y.Z`. The only place the version is edited.
- [CHANGELOG.md](../../CHANGELOG.md) - Keep a Changelog style: `## [Unreleased]` on top, then one `## [X.Y.Z] - date` section per release, newest first, with Added, Changed and Fixed lists and PR links.
- Every `package.json` (root, `apps/web`, `packages/*`) has a `version` that equals `VERSION`, and so does the desktop crate, in `src-tauri/Cargo.toml` and its `Cargo.lock` entry. The updater compares a release with the crate version (see [desktop-app.md](desktop-app.md)).
- `__APP_VERSION__`, a build-time string constant set by [vite.config.ts](../../apps/web/vite.config.ts) `define` from `VERSION` and declared in [vite-env.d.ts](../../apps/web/src/vite-env.d.ts). There is no runtime file read or request.
- The saved-project `schemaVersion` is separate (see [projects-and-persistence.md](projects-and-persistence.md)); it changes only when the stored data shape changes, never because the app version changed.
- A `.roomplan` export records the exporting app version as `appVersion` in its `manifest.json`, for information only. Import decides by the file's own `formatVersion` and the project's `schemaVersion`, never by the app version (see [projects-and-persistence.md](projects-and-persistence.md)).

## Code map

- [AppVersion.tsx](../../apps/web/src/app/AppVersion.tsx) - the small `v<version>` line, `data-testid="app-version"`. It is the last child of the desktop footer and sits at the right end of the phone bottom bar; see [app-shell.md](app-shell.md).
- [check-version.mjs](../../scripts/check-version.mjs) - `checkVersion({ version, packageVersions, changelog })`, `crateVersion` for the Cargo files and `pnpm version-check`.
- [sync-version.mjs](../../scripts/sync-version.mjs) - `pnpm version:sync` copies `VERSION` into every `package.json`, keeping 2-space JSON and a trailing newline, and into the Cargo files (`withCrateVersion`).

## Key flows

Every pull request adds a line under `## [Unreleased]` in the right list (Added, Changed or Fixed), with its PR link.

To release:

1. Rename `## [Unreleased]` to `## [X.Y.Z] - YYYY-MM-DD` and add a fresh empty `## [Unreleased]` above it.
2. Edit `VERSION` to `X.Y.Z`.
3. Run `pnpm version:sync`.
4. Run `pnpm version-check`.
5. After merge, tag the commit `vX.Y.Z` and push the tag. That builds and publishes the desktop release (see [desktop-app.md](desktop-app.md)).

## Rules and invariants

- `VERSION` is valid semver, every `package.json` and the desktop crate version equal it, and `CHANGELOG.md` has a `## [VERSION]` heading. `pnpm version-check` enforces this; it runs right after `docs-check` in `pnpm check` and in CI.
- The version is never read at runtime; it is baked in at build time.
- The version moves to `1.0.0` only when everything in the current milestone (see the PRD) is done.

## Tests

- [check-version.test.mjs](../../scripts/check-version.test.mjs) - valid and invalid semver, a mismatched or missing package version, a missing changelog heading (and that `1.2.30` does not satisfy `1.2.3`), and reading the crate version.
- [sync-version.test.mjs](../../scripts/sync-version.test.mjs) - writing the crate version without touching other packages or line endings.
- [AppVersion.test.tsx](../../apps/web/src/app/AppVersion.test.tsx) - the text equals the `VERSION` file. [Shell.test.tsx](../../apps/web/src/app/Shell.test.tsx) and [PhoneShell.test.tsx](../../apps/web/src/app/PhoneShell.test.tsx) check it appears in each shell.

## Known gaps and decisions

- The version files and changelog are edited by hand (steps above). The tag check and the release itself are automated.
- The version line is not a link and does not open a changelog view.
