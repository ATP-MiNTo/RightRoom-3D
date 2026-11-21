# Testing

Status: Built. PRD: [Non-functional requirements](../PRD.md#non-functional-requirements). Related: [app-shell.md](app-shell.md), [derived-state-and-workers.md](derived-state-and-workers.md). Dev infrastructure, not user-facing.

## Purpose

How the code is checked. Three layers plus build gates, all run by `pnpm check` and by CI on every pull request.

- Unit tests (Vitest, node) for `packages/geometry`, `packages/units`, `packages/schema` and `packages/calibration`, with a 90% line coverage gate. `scripts/*.test.mjs` (the docs checker) also runs in the Vitest `packages` project.
- Component and store tests (Vitest, jsdom, Testing Library) in `apps/web/src`. Web code is not in the coverage gate.
- Playwright e2e for the acceptance checks in the PRD.
- A docs check, a version check and a bundle size gate.

## Data model

None persisted. Test hooks expose app state to Playwright (see Code map).

## Code map

Config:

- [vitest.config.ts](../../vitest.config.ts) - two projects, `packages` (node, `packages/*/src/**/*.test.ts` and `scripts/*.test.mjs`) and `web` (jsdom, `apps/web/src/**/*.test.{ts,tsx}`, setup file); coverage over geometry, units, schema and calibration with a 90% line threshold.
- [setup.ts](../../apps/web/src/test/setup.ts) - jsdom setup. [package.json](../../package.json) - root scripts.
- [eslint.config.js](../../eslint.config.js) - lint, including the package-boundary rule.
- [ci.yml](../../.github/workflows/ci.yml) - the pipeline.

Test hooks:

- [testHooks.ts](../../apps/web/src/app/testHooks.ts) - `installTestHooks` exposes `window.__RP_TEST__` only when `import.meta.env.VITE_E2E === '1'` (it includes `glassGroups`, which lists the window pane groups with their opacity bucket, material opacity, depth write, shadow flags and `shadowOpacity` (the opacity of the pane's dithered shadow, 0 when it casts none), and `topDownProbe`, which renders the 3D scene once from straight above over a plan box and reads the floor's pixels (with the renderer alone, never the effect composer), `viewProbe`, which draws one frame of the normal view (through the effect composer at quality 3 and up, with screen-space reflections at 4 and 5) and reads the brightness and colour around world points, and `lampClientPoint`, and `variantView()`: the compare choices and opacity, the object and lamp ids the plan draws (`data-kind`) and its ghosts with their opacity, the objects and lamps in the 3D scene, every 3D ghost object with its materials' opacity, transparency and depth write and whether it casts, and the distinct ghost material opacities; see [rooms.md](rooms.md)): project, history cursor, UI state, render timings (`lastMeshUpdateMs`, `sceneVersion`), the seq and label of every kept history entry (`getHistoryLabels`, see [history.md](history.md)), a geometry report (bulkheads, ceiling gap and overlap), object world boxes in mm, plan coordinate conversion (`toMm`, `toScreen`), plan scale and origin setters, the measure readout text, `flushSave`, the wall tool's last snap result (`getWallSnap`, see [wall-snapping.md](wall-snapping.md)), the room-side length of every wall that faces a room (`getInnerLengths`), `lighting()` (`envLight`, `ao` and `aoAntialias` (the ambient occlusion and anti-aliasing of the last composed frame), `reflections` and `reflectionsHalfRes` (whether that frame had screen-space reflections, and at half resolution), the rendered sun, moon and ambient intensities, the sun and moon elevation and azimuth and every lamp's light, read from [lightRegistry.ts](../../apps/web/src/viewport3d/lightRegistry.ts), see [environment-lighting.md](environment-lighting.md)), `feedFrames(ms, count)` (feeds the quality frame guard frames on a fake clock; in this build real frames never reach the guard, so specs keep the level they set), `deviceCheck()` (the device check's signals as the browser reports them and the level they give; the check itself runs in this build only with `?devicecheck=1` in the URL, so specs start at the default level 3; see [environment-lighting.md](environment-lighting.md)), `planExportSvg(options)` (the plan export SVG for the open project with the dialog's defaults, loaded on demand; see [plan-view.md](plan-view.md)), `lastViewCapture()` (the last 3D view screenshot's size and whether it was drawn through the effect composer; see [viewport-3d.md](viewport-3d.md)), `setBackupDates({ lastExportAt, firstSaveAt })` (writes the backup reminder's `meta` dates, null deletes one, and has the reminder read them again) and `backupDates()` (see [projects-and-persistence.md](projects-and-persistence.md)), and `ready()` (true once `bootstrap()` has finished, `isBootstrapDone()`, and the keyboard shortcuts are installed, `shortcutsInstalled()`).
- `bootstrapped()` in `testHooks.ts` is true once bootstrap is done, without needing the shortcuts, because the phone shell installs none; `ready()` still needs both.
- [bootstrap.ts](../../apps/web/src/app/bootstrap.ts) - `flushSave`, `isBootstrapDone`.
- [setDbForTests](../../apps/web/src/persistence/db.ts) in `db.ts` swaps the database in unit tests (uses fake-indexeddb).

E2E:

- [playwright.config.ts](../../e2e/playwright.config.ts) - Chromium, 1600 x 900, SwiftShader flags, web server `pnpm -F web preview` on port 4173.
- [helpers.ts](../../e2e/helpers.ts) - `RpHooks`, `openApp`, `reloadApp`, `openLighting`, `clickAddLamp`, `setEnvLight` and `expectEnvLight` (through the Lighting menu), phone e2e uses Playwright's context `geolocation` and `permissions` for the nearest-site cases, the pixel probe over a small frame (`topDownProbe`, in the lighting spec, checks that the floor next to a box base on the shadow side is dark, which the old shadow biases failed), `pickOpening` and `pickObject` (hover the Door, Window or Object menu, then click an item), `openExport` (hover the Export menu, pick Export plan or Export view), `clickAt`, `dragMm`, `drawChain`, `drawStandardRoom`, `waitSaved`.
- Specs: [cabinet-resize.spec.ts](../../e2e/cabinet-resize.spec.ts), [helpers-off.spec.ts](../../e2e/helpers-off.spec.ts), [history-menu.spec.ts](../../e2e/history-menu.spec.ts), [history-panel.spec.ts](../../e2e/history-panel.spec.ts) (Revert and Restore from the History log; see [history.md](history.md)), [l-ceiling.spec.ts](../../e2e/l-ceiling.spec.ts), [layout-modes.spec.ts](../../e2e/layout-modes.spec.ts), [layout-resize.spec.ts](../../e2e/layout-resize.spec.ts), [length-mode.spec.ts](../../e2e/length-mode.spec.ts), [library-polish.spec.ts](../../e2e/library-polish.spec.ts) (library tags, search, rename, delete and a group item; see [library.md](library.md)), [lighting.spec.ts](../../e2e/lighting.spec.ts), [linked-library.spec.ts](../../e2e/linked-library.spec.ts), [materials-apply.spec.ts](../../e2e/materials-apply.spec.ts), [materials-photo.spec.ts](../../e2e/materials-photo.spec.ts), [materials.spec.ts](../../e2e/materials.spec.ts), [notch.spec.ts](../../e2e/notch.spec.ts), [persistence.spec.ts](../../e2e/persistence.spec.ts), [phone.spec.ts](../../e2e/phone.spec.ts) (390 x 844 phone shell with the sun controls, theme, L.Quality, site, note and version in the sidebar, closed by its Settings header; see [app-shell.md](app-shell.md)), [plan-cursor.spec.ts](../../e2e/plan-cursor.spec.ts), [plan-export.spec.ts](../../e2e/plan-export.spec.ts) (plan PNG and PDF and the 3D screenshot through `page.waitForEvent('download')`, with the PNG size read from IHDR; see [plan-view.md](plan-view.md)), [plan-footprints.spec.ts](../../e2e/plan-footprints.spec.ts), [property-hints.spec.ts](../../e2e/property-hints.spec.ts), [quality-guard.spec.ts](../../e2e/quality-guard.spec.ts) (the frame guard through `feedFrames` and the device check with `?devicecheck=1`; see [environment-lighting.md](environment-lighting.md)), [room-shell.spec.ts](../../e2e/room-shell.spec.ts), [roomplan.spec.ts](../../e2e/roomplan.spec.ts) (`.roomplan` export through `page.waitForEvent('download')` and import into a fresh browser context with `setInputFiles`; see [projects-and-persistence.md](projects-and-persistence.md)), [shared-wall.spec.ts](../../e2e/shared-wall.spec.ts), [sofa-import.spec.ts](../../e2e/sofa-import.spec.ts), [theme.spec.ts](../../e2e/theme.spec.ts), [variants.spec.ts](../../e2e/variants.spec.ts) (room designs and compare mode; see [rooms.md](rooms.md)), [wall-latency.spec.ts](../../e2e/wall-latency.spec.ts), [wall-snapping.spec.ts](../../e2e/wall-snapping.spec.ts).
- Fixtures: [make-sofa-glb.mjs](../../e2e/fixtures/make-sofa-glb.mjs) builds `sofa.glb`. [make-compressed-glbs.mjs](../../e2e/fixtures/make-compressed-glbs.mjs) compresses it into `sofa-draco.glb` and `sofa-meshopt.glb` (run by hand with `node e2e/fixtures/make-compressed-glbs.mjs`; it needs the `@gltf-transform/*`, `draco3dgltf` and `meshoptimizer` devDependencies, and the outputs are committed). Only fixtures we generated are committed, never third-party models. Real Draco decoding needs a Worker, which jsdom lacks, so it is covered by [sofa-import.spec.ts](../../e2e/sofa-import.spec.ts) and not by Vitest.

Scripts:

- [check-bundle.mjs](../../scripts/check-bundle.mjs) - fails if the start-up JS is over 800 kB gzipped: the entry chunk (`index-*.js`) plus every chunk `dist/index.html` loads with it (the module script and the `modulepreload` links, such as the shared three and r3f chunks); lazy chunks (the 3D view, the maker, decoders) are not counted. `startupChunks` and `startupSize` are exported; or if any `dist/assets/*.js` contains `__RP_TEST__` (the e2e hooks). `findTestHooks` is exported too; all are covered by [check-bundle.test.mjs](../../scripts/check-bundle.test.mjs).
- [check-version.mjs](../../scripts/check-version.mjs) - the version guard (`pnpm version-check`): `VERSION` is semver, every `package.json` version matches, and `CHANGELOG.md` has the `## [VERSION]` heading; `checkVersion` is exported and covered by [check-version.test.mjs](../../scripts/check-version.test.mjs). [sync-version.mjs](../../scripts/sync-version.mjs) (`pnpm version:sync`) copies `VERSION` into every `package.json`. See [versioning.md](versioning.md).
- [check-docs.mjs](../../scripts/check-docs.mjs) - the docs drift guard; its unit test is [check-docs.test.mjs](../../scripts/check-docs.test.mjs). It strips fenced code (indented fences too, and a closing fence must repeat the opener's run) and inline code before checking links. Link targets lose `?query` and `#anchor`, are percent-decoded, and may be written as `<path with spaces>`. The index table's status is read from its `Status` column and must be exactly Built, Partial or Not built. A doc with two index rows is reported. The success line counts feature docs other than README.

## Key flows

1. `pnpm check` runs, in order: `docs-check`, `version-check`, `typecheck`, `lint`, `format:check`, `test:coverage`, `build` (production), `bundle-check`, `build:e2e` (rebuilds `dist` with the test hooks), `e2e`.
2. CI ([ci.yml](../../.github/workflows/ci.yml)) job `web` runs the same steps (docs check and version check first), installs Chromium with `playwright install chromium --with-deps`, then runs `pnpm e2e`. After `bundle-check` it runs `pnpm build:e2e`, which replaces the production `dist` with the hooks build that the specs need. It uploads `test-results/` on failure. Job `converter` is a no-op placeholder.
3. Locally: run `pnpm build:e2e` before `pnpm e2e`, because preview serves `apps/web/dist`. Use the Chromium already on the machine; do not run `playwright install` locally.
4. An e2e spec opens the app with `openApp`, drives it with plan-coordinate helpers, and reads state through `window.__RP_TEST__`.
5. `openApp` and `reloadApp` share one readiness wait: plan visible, saved, 3D canvas visible, and `__RP_TEST__.ready()`. The hooks are installed before bootstrap, so their existence alone does not mean the app is ready; `ready()` means bootstrap is done and shortcuts are installed. Before waiting, `waitReady` checks that `ready` is a function and throws a clear error if not, which means the preview is a stale build: run `pnpm build:e2e` and stop any preview on port 4173.

## Rules and invariants

- Test hooks exist only in builds made with Vite mode `e2e` (`vite build --mode e2e`), which only `pnpm build:e2e` uses. [vite.config.ts](../../apps/web/vite.config.ts) maps that mode to `import.meta.env.VITE_E2E = '1'` through `define`, so no `.env` file (git-ignored) and no shell variable syntax are needed and the script works on Windows, macOS and Linux. Other modes use `process.env.VITE_E2E` if set, else empty. `pnpm build` is the production build and drops them. `scripts/check-bundle.mjs` (`pnpm bundle-check`) fails if `__RP_TEST__` appears in any `dist/assets/*.js`, so run it right after `pnpm build`; CI and `pnpm check` build the e2e variant only afterwards.
- Unit tests for `geometry`, `units`, `schema` and `calibration` keep 90% line coverage.
- Component tests cover key UI; e2e tests cover the PRD acceptance checks.
- E2E port note: Playwright serves the preview on port 4173 and reuses a server that is already listening there when not in CI. A stale preview from an older build, or another project on that port, makes specs run against the wrong build. Stop it before running `pnpm e2e` if results look wrong.
- Browser APIs the app only reads, such as `navigator.storage.estimate`, are faked in e2e with `page.addInitScript` before the app loads (see [storage-health.spec.ts](../../e2e/storage-health.spec.ts)), not with a test hook. In component tests jsdom has no `navigator.storage`; add it with `Object.defineProperty(navigator, 'storage', …)` and delete it after, because replacing the whole `navigator` breaks Dexie (it reads `navigator.userAgent`). Pure code takes plain objects through `vi.stubGlobal` (see [storageHealth.test.ts](../../apps/web/src/persistence/storageHealth.test.ts)).
- The storage and backup notices appear in an e2e run only when a spec fakes high usage or seeds old backup dates; a fresh context has a fresh first save and real usage far below its quota.
- After any reload, use `reloadApp` before sending keys. A bare `page.reload()` can return while the store already holds the project but the shortcut listener is not attached yet.

## Tests

This doc is about the test setup itself. The checks for the setup are the CI run and:

- [check-bundle.test.mjs](../../scripts/check-bundle.test.mjs) - `findTestHooks`: clean bundle, files that mention `__RP_TEST__`, non-JS files ignored; `startupChunks` and `startupSize`: entry plus preloaded chunks only, gzip sum, missing entry.
- [check-docs.test.mjs](../../scripts/check-docs.test.mjs) - the docs checker's rules: link targets (query, `%20`, angle brackets), indented and 4-backtick fences, index status (`Biult`, `built`), duplicate index rows.
- [shortcuts.test.ts](../../apps/web/src/app/shortcuts.test.ts) - the listener is reference-counted: two installs, one cleanup keeps the keys working; cleanups are idempotent.
- [localPrefs.test.ts](../../apps/web/src/persistence/localPrefs.test.ts) - the localStorage helper.
- The bootstrap test in `persistence.test.ts` also checks `isBootstrapDone()`.
- [persistence.test.ts](../../apps/web/src/persistence/persistence.test.ts) - shows the fake-indexeddb pattern.

## Known gaps and decisions

- Web code is not in the coverage gate.
- No visual screenshot diff, performance tracing or device checklist (TECH_SPEC testing table).
- `test-results/` and `coverage/` are generated and ignored by git.
- No direct unit tests for the derived-state and worker pipeline (see [derived-state-and-workers.md](derived-state-and-workers.md)).
