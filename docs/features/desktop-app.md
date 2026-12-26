# Desktop app

Status: Built. PRD: [Data, storage and architecture](../PRD.md#data-storage-and-architecture). Related: [updates.md](updates.md), [versioning.md](versioning.md), [offline-install.md](offline-install.md), [projects-and-persistence.md](projects-and-persistence.md), [testing.md](testing.md).

## Purpose

RightRoom 3D as an installed app for Windows, macOS (Apple Silicon) and Linux: the same web app in its own window, with in-app updates on Windows and macOS (see [updates.md](updates.md)). The PRD does not ask for a desktop app. There is still no backend and no local server.

The desktop app keeps its own projects. They are not the ones stored in a browser, even on the same computer. To move a project, export it as a `.roomplan` file from one (Projects dialog) and import it in the other; history is not carried over (see [projects-and-persistence.md](projects-and-persistence.md)).

The builds are not signed with a paid certificate. On first start Windows SmartScreen shows "Windows protected your PC" (More info, then Run anyway). macOS Gatekeeper refuses the ad hoc signed app until the person allows it in System Settings, Privacy and Security (Open Anyway).

## Data model

No schema of its own. Projects stay in IndexedDB of the app's webview, under one fixed origin (`tauri://localhost`, on Windows `http://tauri.localhost`), so they survive restarts and updates. The identifier `com.atpminto.rightroom` names the app data folder; changing it, the origin or the Windows scheme would lose sight of stored projects. The only files the shell writes itself are the update files (see [updates.md](updates.md)) and exports in the Downloads folder.

## Code map

- [tauri.conf.json](../../src-tauri/tauri.conf.json): product name, identifier, CSP, `capabilities: []`, bundle targets (NSIS per user, MSI, DMG, app, deb, AppImage), macOS 11.0 and ad hoc signing. [tauri.linux.conf.json](../../src-tauri/tauri.linux.conf.json) names the Linux binary `rightroom`. [tauri.updater.conf.json](../../src-tauri/tauri.updater.conf.json) is the release overlay.
- [hooks.nsh](../../src-tauri/nsis/hooks.nsh): added to Tauri's NSIS template; checks the folder picked in the Windows installer.
- [Cargo.toml](../../src-tauri/Cargo.toml): the crate `rightroom-desktop`. Icons in `src-tauri/icons` were made from [favicon.svg](../../apps/web/public/favicon.svg) with `pnpm tauri icon`, keeping only the files the config names.
- [lib.rs](../../src-tauri/src/lib.rs): plugins (single instance, updater), the window (`run`, `build_window`) and its navigation, new window and download rules.
- [commands.rs](../../src-tauri/src/commands.rs): the update commands, the only calls the page can make.
- [origin.rs](../../src-tauri/src/origin.rs): which URLs are the app's own.
- [download.rs](../../src-tauri/src/download.rs): where an exported file is saved.
- [update/](../../src-tauri/src/update/mod.rs): the update service (see [updates.md](updates.md)).
- [desktop.yml](../../.github/workflows/desktop.yml) and [release-manifest.mjs](../../scripts/release-manifest.mjs): builds and releases.
- Root scripts: `pnpm desktop:dev` (the window on the Vite dev server, port 5173), `pnpm desktop:build` (builds the web app, then the installers into `src-tauri/target/release/bundle`), `pnpm tauri`.

Building needs Rust (1.90 or newer) and the Tauri system libraries; on Debian or Ubuntu `libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libssl-dev pkg-config`.

## Key flows

1. Start: `run` registers single instance first, then the updater only when its config is complete. In setup, a saved update is applied (`apply_pending`, see [updates.md](updates.md)), then the window `main` is built (1440 x 900, at least 1024 x 640, centred) showing the embedded `index.html`.
2. A second launch shows and focuses the running window and exits.
3. Export: the page clicks a `download` link with a `blob:` URL (`downloadFile` in [projectFile.ts](../../apps/web/src/app/projectFile.ts)). `download::accept` cancels anything that is not a `blob:` URL of the app's own origin. The webview proposes a path built from the link's name; only its file name is kept. It must end in `.roomplan`, `.png` or `.pdf`; separators and control characters are removed, leading dots and Windows device names are neutralised, and the stem is cut to 180 bytes. The file goes to the Downloads folder. A taken name gets a number: the webview itself may add ` (1)`, and `free_path` adds ` (2)` and so on if the name is still taken. Nothing is overwritten.
4. Install on Windows with the NSIS `-setup.exe`: it installs for the current user without elevation, by default in `%LOCALAPPDATA%\RightRoom 3D`. Leaving the folder page tries to create the folder and a file in it, then removes what it created. If Windows refuses, a message names the folder and the page stays, so another can be picked.
5. Release (steps for the owner):
   1. Once: run `pnpm tauri signer generate -w <a path outside the repository>/rightroom.key` and choose a password. Keep the private key and password safe: without them installed apps cannot be updated again.
   2. Paste the content of `rightroom.key.pub` into `plugins.updater.pubkey` in [tauri.updater.conf.json](../../src-tauri/tauri.updater.conf.json) (replacing `REPLACE_WITH_UPDATER_PUBLIC_KEY`) and commit it.
   3. In GitHub, Settings, Secrets and variables, Actions, add `TAURI_SIGNING_PRIVATE_KEY` (the content of `rightroom.key`) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
   4. For each release, follow [versioning.md](versioning.md), then tag the merged commit `vX.Y.Z` and push the tag.
6. The tag starts the Desktop workflow. `preflight` fails at once on the placeholder key, a missing secret or a tag that is not `VERSION`. `bundle` builds Windows and macOS with signed updater artifacts and Linux plain. `release` writes `latest.json` (the newest 30 changelog entries as notes, `Unreleased` left out) and creates the GitHub release. A manual run, or a pull request that touches `src-tauri` or the workflow, only builds: the installers are artifacts of the run, without the updater. The releases must be publicly downloadable, or installed apps cannot read them.

## Rules and invariants

- Updates run the installer again, so the app must be installed in a folder the person can write to. Passive and silent runs skip the folder page and its check.
- `hooks.nsh` redefines MUI2's `MUI_PAGE_DIRECTORY` to add a leave function, because the Tauri template offers no hook there. Check it again when the Tauri CLI changes its template.
- The page gets no plugin or core permission: `security.capabilities` stays `[]` and `withGlobalTauri` false. The update commands take no argument and answer only the window `main` while it shows the app's own origin.
- Navigation is limited to the app's own origin (and `blob:` URLs of it, which WebKitGTK reports when a download link is clicked; the dev server only in debug builds). New windows are refused.
- The macOS webview shows no `window.confirm`, `window.prompt` or `alert` and answers as if cancelled. Never call them directly: use `askConfirm` or `askText` from [ask.ts](../../apps/web/src/app/ask.ts) (ESLint enforces it). In the browser they are the native dialogs; in the desktop app, on every system, they are a modal of the app ([AskDialog.tsx](../../apps/web/src/app/AskDialog.tsx) on the shared [Modal.tsx](../../apps/web/src/app/Modal.tsx), loaded on first use). A confirmation starts on Cancel, keys do not reach the app's shortcuts, and a second question while one is open counts as cancelled. The answer comes later, so callers check again that what they act on is still there.
- Tauri's drag and drop handler is off, so dropped photos reach the materials dialog.
- The service worker is never registered in the desktop app (see [offline-install.md](offline-install.md)).
- Content Security Policy: everything from the app itself, no remote script or request. `img-src` and `connect-src` allow `blob:` and `data:` (textures of GLB models, plan export, stored photos), `connect-src` the Tauri IPC, `worker-src` `blob:` (Draco and HEIC decoders), `script-src` `'wasm-unsafe-eval'` (Draco, Meshopt, Manifold). `style-src` has `'unsafe-inline'` and Tauri is told not to rewrite it. Tauri adds hashes for its own scripts and the theme script in `index.html`.
- `script-src` also has `'unsafe-eval'`, only because the HEIC decoder (`heic2any`) builds functions from strings inside its worker, which inherits the page's policy. Without it the conversion never answers (tried on WebKitGTK). Drop it if the decoder is replaced.
- The crate version equals `VERSION` (`pnpm version-check`).
- The private signing key is never committed.

## Tests

`cargo test` in `src-tauri`: origin rules (`origin.rs`), download names and placement (`download.rs`), the commands through Tauri's mock runtime, including a remote origin and another window (`commands.rs`), and the update modules (see [updates.md](updates.md)). CI also runs `cargo fmt --check` and clippy for Linux and `aarch64-apple-darwin` (see [testing.md](testing.md)). [release-manifest.test.mjs](../../scripts/release-manifest.test.mjs) covers the release files. [ask.test.tsx](../../apps/web/src/app/ask.test.tsx) covers both ways of asking, and [desktop-updates.spec.ts](../../e2e/desktop-updates.spec.ts) renames and deletes a project through the in-app dialogs with stand-in Tauri globals. The window itself has no automated test.

## Known gaps and decisions

- The macOS build has not been tried by hand; the Windows one was installed on one computer. The installer's folder check was tried only under Wine, and has no automated test.
- No code signing certificate and no notarisation, hence the warnings above.
- No Intel macOS build. Linux has no in-app updates.
- The update installs the NSIS `-setup.exe` on Windows; people should install with it rather than the MSI.
- macOS 11.0 to 11.2 has no webview download support, so exports do not work there.
- A web build with a service worker is embedded as it is; its files are unused in the app.
