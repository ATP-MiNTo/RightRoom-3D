# Updates

Status: Built. PRD: [Data, storage and architecture](../PRD.md#data-storage-and-architecture). Related: [desktop-app.md](desktop-app.md), [app-shell.md](app-shell.md), [offline-install.md](offline-install.md), [versioning.md](versioning.md).

## Purpose

The desktop app says when a newer release exists, shows what changed, downloads it with a progress bar, then installs it and restarts, now or at the next start. After an update installed itself, a "what's new" dialog shows the merged notes once. An update never starts over unsaved work.

The browser build shows none of this: no pill, no switch, no timer and no request. It keeps its own notice for a new service worker (see [offline-install.md](offline-install.md)).

## Data model

Nothing in the project or IndexedDB. Two per-device values in `localStorage`, through [localPrefs.ts](../../apps/web/src/persistence/localPrefs.ts):

- `rp.updateCheck` - "Check for updates daily", on unless the value is `false`. It only controls the automatic check; the pill always checks by hand.
- `rp.updateCheckedAt` - when the last answered check finished, in milliseconds.

The rest is the non-persisted Zustand store `useUpdate` in [update-store.ts](../../apps/web/src/update/update-store.ts): `supported` (`null` until the app has answered), `installable`, `state`, `latest`, `entries`, `mode`, `progress`, `speed` (bytes per second), `message`, `flash`, `countdown`, `saving`, `whatsNew`, `dialogOpen` and `checkDaily`.

### Commands

The page reaches the app only through these commands, none of which takes an argument (`invoke` from `@tauri-apps/api/core`):

| Command           | Answers  | Does                                        |
| ----------------- | -------- | ------------------------------------------- |
| `update_state`    | Snapshot | The cached state. Never fetches.            |
| `update_check`    | Snapshot | Runs or joins the one check.                |
| `update_download` | boolean  | True when the download started.             |
| `update_defer`    | boolean  | True when keeping it for next start began.  |
| `update_install`  | boolean  | True when the install started.              |
| `update_seen`     | null     | Clears the what's-new notes.                |

A Snapshot is:

```json
{
  "supported": true,
  "installable": true,
  "state": "idle | checking | none | available | downloading | ready | deferred | installing | error",
  "current": "0.5.1",
  "latest": "0.6.0",
  "entries": [
    { "version": "0.6.0", "date": "2027-01-02", "groups": [{ "title": "Added", "items": ["Text."] }] }
  ],
  "mode": "now | next | null",
  "progress": { "done": 3200000, "total": 7400000 },
  "whatsNew": { "from": "0.5.1", "entries": [] }
}
```

`latest`, `mode`, `progress` and `whatsNew` may be `null`, as may `progress.total`. `entries` is newest first, at most 30 entries, 8 groups an entry and 40 items a group; an item is at most 600 characters and a group title 40; `date` is `YYYY-MM-DD` or empty. `parseUpdate` refuses a whole snapshot that breaks any of this or has another key. `"supported": false` means the build has no updater config.

### State machine

```text
idle/none/error --check--> checking --> none | available | error
available --download--> downloading (mode now) --> ready --countdown--> installing --> restart
available | ready --defer--> downloading (mode next) --> deferred
deferred --install--> installing
downloading failed --> available      installing failed --> ready | deferred | available
```

## Code map

Web:

- [UpdateSlot.tsx](../../apps/web/src/update/UpdateSlot.tsx) - `UpdateSlot` (in the footer) and `DailyCheckSlot` (in the Projects dialog). They render nothing unless `isTauri()`, and load the rest lazily.
- [DesktopUpdates.tsx](../../apps/web/src/update/DesktopUpdates.tsx) - makes the controller with the real `invoke` and the project save, and renders the pill and the dialogs.
- [update-client.ts](../../apps/web/src/update/update-client.ts) - `parseUpdate` and `createUpdateClient` over an injectable `Invoke`.
- [update-controller.ts](../../apps/web/src/update/update-controller.ts) - `UpdateController`: the schedule, the manual check, the polls, the speed, the countdown and the save before an install.
- [check-schedule.ts](../../apps/web/src/update/check-schedule.ts) - `nextCheckAfter`, `lastCheckSlotAtOrBefore`, `isCheckDue`.
- [UpdatePill.tsx](../../apps/web/src/update/UpdatePill.tsx), [UpdateDialog.tsx](../../apps/web/src/update/UpdateDialog.tsx) (`UpdateDialog`, `WhatsNewDialog`), [DailyCheckRow.tsx](../../apps/web/src/update/DailyCheckRow.tsx), [update.css](../../apps/web/src/update/update.css). The dialogs use the shared [Modal.tsx](../../apps/web/src/app/Modal.tsx) and [modal.css](../../apps/web/src/app/modal.css).
- [downloads-note.ts](../../apps/web/src/update/downloads-note.ts) - the "in your Downloads folder" line on export messages.

Desktop app:

- [commands.rs](../../src-tauri/src/commands.rs) - the six commands.
- [update/mod.rs](../../src-tauri/src/update/mod.rs) - `UpdateService`, the cached state and the next-start step. [update/notes.rs](../../src-tauri/src/update/notes.rs) - versions and release notes. [update/store.rs](../../src-tauri/src/update/store.rs) - the saved files. [update/tauri_backend.rs](../../src-tauri/src/update/tauri_backend.rs) - the updater plugin and the signature check.

## Key flows

1. Schedule. The automatic check is due at 03:00 local time. At start it runs if none ever ran, the last one was before the most recent 03:00, or the stored time is in the future; otherwise the page only reads `update_state`. One timer waits for the next 03:00 and is re-armed after it fires and when the window shows again. A failed check is not recorded and the automatic one waits 30 minutes. With the switch off nothing runs by itself; turning it on checks at once if one is due.
2. Pill (before the version in the footer). `Check for updates` runs a manual check; `Checking…`; `Up to date` or `Couldn't check` for 3 s after a manual check; `Update ready` (pulsing); `Downloading N%` with a fill; `Updates on next start`; `Installing…`. In the last four a click opens the dialog. In a desktop build without an updater the pill stays, and a click shows "This build doesn't update itself. Install a release to get updates." for 10 s.
3. A newly found version opens the dialog by itself, once per version and page load.
4. Dialog, "Update to vX", with the notes of every release up to `latest`. Offer: Later, Update on next start, Update now. Downloading: Hide (or Close for next start) and a progress bar with MB and speed. Ready after Update now: a 5 s countdown on one button that reads "Cancel update (N)" on hover and focus. Deferred: Close and Restart and update now. Installing: a disabled "Installing…". A download or install that went back a step shows "The update did not finish. Try again." Escape and the backdrop close every view but the countdown and installing.
5. Poll: `update_state` every second, only while downloading or installing (and five times after deferring a ready update), one read after another, paused while the window is hidden.
6. Save before install. At the end of the countdown, or on Restart and update now, the controller awaits `flushSave`. If the save status is then `error`, nothing is installed: "Your latest changes could not be saved, so the update did not start." Cancel during the save wins, and a second request while it runs is ignored.
7. Next start: the app installs a saved update before the window opens (see [desktop-app.md](desktop-app.md)).
8. What's new: the first snapshot with `whatsNew` opens "Updated to vX" with the notes and Close; closing it calls `update_seen`.

## Rules and invariants

- No install starts without a successful save after the person asked for it.
- Release notes are shown as text, never as HTML.
- The browser build loads none of the update code beyond `UpdateSlot` and `isTauri`, starts no timer and shows nothing.
- The service worker never registers in the desktop app (`pwaEnabled`).
- The updater is reached only through the six commands. The page has no plugin or core permission.
- Keys pressed in the dialogs do not reach the app's shortcuts.

## Tests

- [check-schedule.test.ts](../../apps/web/src/update/check-schedule.test.ts) - 03:00, daylight saving, a skipped hour, month, year and leap-day rollovers, and when a check is due.
- [update-client.test.ts](../../apps/web/src/update/update-client.test.ts) - the snapshot check and failed commands.
- [update-controller.test.ts](../../apps/web/src/update/update-controller.test.ts) - fake timers and a fake app: checks, flash, retry, download, speed, countdown, cancel, failures, the save before install and no overlapping reads.
- [UpdateUi.test.tsx](../../apps/web/src/update/UpdateUi.test.tsx) - the pill's labels, both dialogs, the switch, and nothing in the browser. Fakes are in [updateFakes.ts](../../apps/web/src/test/updateFakes.ts).
- [desktop-updates.spec.ts](../../e2e/desktop-updates.spec.ts) - a fake `__TAURI_INTERNALS__`: offer, download, countdown, cancel; no pill in the browser.

The commands and the service are tested with `cargo test` (see [desktop-app.md](desktop-app.md)).

## Known gaps and decisions

- Not tried against a real release: the page side is tested against a fake app only.
- Decision: the page schedules the checks, so the switch needs no setting on the app side.
- Decision: the switch is at the foot of the Projects dialog, under Storage; there is no settings screen.
- A ready update is held in memory: closing the app loses it unless "Update on next start" saved it.
- Phones have no pill; the desktop window cannot be that narrow (its minimum width is 1024 px).
