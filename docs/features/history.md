# History

Status: Partial. PRD: [History log](../PRD.md#history-variants-and-export). Related: [projects-and-persistence.md](projects-and-persistence.md), [app-shell.md](app-shell.md), [derived-state-and-workers.md](derived-state-and-workers.md).

## Purpose

Every commit records an entry in a linear log, so the user can undo and redo with Ctrl/Cmd+Z, Ctrl+Shift+Z, Ctrl+Y or the toolbar buttons, and jump to any kept entry from the History menu (a clock button between Undo and Redo). The log and its cursor are saved, so undo works after a reload. A commit after an undo drops the redo branch.

Rows follow the PRD format `<Name> · <Field> (<before> → <after>)`, for example "Sofa · Width (180 cm → 200 cm)", and show the time of the change. Rows are grouped under day headers ("Today", "Yesterday" or a short date). The action label ("Change wall length") is the row's tooltip. Entries follow the object: a renamed target shows its current name, with the old one in the tooltip.

Differences from the PRD: there is no History panel and no per-entry revert. The menu only jumps to a point. Undo, redo and jumps are not logged.

## Data model

- `HistoryEntry` in [types.ts](../../packages/schema/src/types.ts): `projectId`, `seq`, `at`, `label`, `targetKind`, `targetId`, optional `targetName`, `field`, optional `lengthMode`, `before`, `after`, `patches`, `inverse`. `HistoryTargetKind` is object, part, wall, opening, ceiling, room, node, light or project. Validated by `historyEntrySchema` and `patchSchema` in [zod.ts](../../packages/schema/src/zod.ts). `targetName` is the target's name when the entry was recorded; it is optional so older rows still parse, and it is not indexed, so the Dexie schema did not change. `lengthMode` is the literal `'centre'`, set only on a wall `length` entry recorded in centre-line mode; absent means room-side, which is also how older entries read, and it is optional for the same reason.
- What `targetKind`, `field`, `before` and `after` hold: a wall gives `length` (inner-face mm in a room, centre-line mm otherwise; in centre-line mode always centre-line mm, with `lengthMode: 'centre'`), `position` (midpoints, when a move changed no length), `thickness`, `grow` or `faces.<side>.<skirting|crown>.<height|depth>`; an object gives `rotation.y`, `rotation.x`, `rotation.z`, `position` (whole positions), `position.y`, `name`, `width`, `depth`, `height`, `locked` or `hidden`; an opening gives `kind`, `width`, `height`, `sill`, `offset`, `frameWidth`, `frameDepth`, `swing`, `hinge`, `activeLeaf`, `leafSplit`, `panels` or `fixedPanel`; a ceiling gives `height` (flat heights in mm, null for a sloped one); a room gives `name`; a lamp gives `position` (whole positions, first), `position.y`, `rotation.y` (its yaw), `length` (a strip's), `on`, `preset`, `kelvin`, `lumens`, `beamAngle` or `tilt`. Mood, environment light and site edits are project-level: `targetKind` project, `targetId` null, and `field` the path below the table (`mood`, `envLight`, `dateTime`, `lat`), read from the `environment` and `site` tables. A project-level row has no name to print, so the menu shows its action label ("Set environment light"); `before` is null when the field was absent and `after` the boolean. A whole add has `field` null, `before` null and `after` the entity; a delete is the reverse. Parts resolve to their object.
- Store: `history {entries, cursor, lastSeq}`, `change {version, dirty, at, kind}` with kind `init`, `commit`, `undo`, `redo` or `load`, and `journal {puts, deleteAfter}` in [projectStore.ts](../../apps/web/src/store/projectStore.ts).
- IndexedDB: table `history` keyed `[projectId+seq]`; the cursor is in `meta` as `cursor:<projectId>`.

## Code map

Schema:

- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts) - entry types and validation.

Web store:

- [projectStore.ts](../../apps/web/src/store/projectStore.ts) - `commit`, `undo`, `redo`, `jumpTo`, internal `jump` (the one step routine they share).
- [history.ts](../../apps/web/src/store/history.ts) - `HISTORY_CAP` (5,000), `describeEntry`: picks the target and field by diffing the project before and after the commit (walls, then node moves, openings, objects, lights, ceilings, rooms), with `primaryPatch` as the fallback; `wallName`; `findEntry` (an entry by seq, or undefined once trimmed) and `canUndoAt` (the cursor entry is still kept).
- [historyFormat.ts](../../apps/web/src/store/historyFormat.ts) - lamp fields read as Power (On or Off), Colour (the preset name), Temperature (`2700 K`), Brightness (lumens, `1600 lm`), Tilt (degrees) and Length; `formatHistoryRow` (pure: entry plus live names to row text and tooltip), `liveNamesOf` (current names of the listed targets), `formatTime`, `dayKey`, `dayHeading`. Its `Intl.DateTimeFormat` instances are module-level.
- [openingKinds.ts](../../apps/web/src/store/openingKinds.ts) - the shared opening kind labels, also used by the Toolbar and Properties panel.
- [journal.ts](../../apps/web/src/store/journal.ts) - `Journal`, `freshJournal`, `mergeJournal`: pending writes, keeping the lowest truncation point.

Web UI:

- [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) - undo and redo keys, ignored while typing.
- [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - Undo and Redo buttons. Redo is enabled from `cursor` and `lastSeq`; Undo from `canUndoAt`, so it is disabled when the entry that undoes the last step was trimmed by the cap.
- [HistoryMenu.tsx](../../apps/web/src/app/HistoryMenu.tsx) - the clock button (`history-menu`, aria-label "History", inline SVG with `aria-hidden`) built on [HoverMenu.tsx](../../apps/web/src/app/HoverMenu.tsx). Rows (`history-row-<seq>`) run newest first, at most the newest 100 entries (`HISTORY_ROWS`), under day headers (`history-day`), each with its text and a `time` element (HH:MM, local), then a "Start" row for seq 0 with no time while the first entry is still kept. The current row has `aria-current="step"`; redo-able rows have `data-redo="true"` and are dimmed. A click calls `jumpTo` and closes the menu. The rows component reads `history` only while the menu is open, so a commit does not re-render the toolbar for the list. It also reads one shallow-compared map of the current names of the listed targets.
- [testHooks.ts](../../apps/web/src/app/testHooks.ts) - `getHistory` (E2E builds only).

Persistence:

- [autosave.ts](../../apps/web/src/persistence/autosave.ts), [load.ts](../../apps/web/src/persistence/load.ts), [db.ts](../../apps/web/src/persistence/db.ts) - write and restore entries and the cursor.

## Key flows

1. `commit(label, recipe, opts)`: `produceWithPatches` (with `reconcile` appended when structural) -> no patches means return false -> `computeDirty` -> `derive` -> `describeEntry` (given the project before and after, both derived states and the length mode) -> drop the redo branch -> cap at 5,000 -> set `project`, `derived` (via `derive`), `history`, `journal`, `change` (version + 1, kind `commit`) and `saveStatus` "unsaved". With `{ record: false }` the commit stops after `computeDirty`: it sets `project`, `derived`, `change` and `saveStatus` only, with no entry, no journal row and no redo truncation (used by the open-time library sync, see [library.md](library.md)).
2. Undo: `undo()` -> `step(-1)`: `applyPatches` with the entry's `inverse` at the cursor, cursor - 1. Redo applies `patches` at cursor + 1. Both run `computeDirty` and `derive` and bump `change` with kind `undo` or `redo`. Neither adds an entry.
3. Jump: `jumpTo(seq)` -> `jump(seq)`: refuse a seq that is not an integer, equals the cursor, is below 0 or is above `lastSeq`. Going back it collects the `inverse` patches of the entries from the cursor down to seq + 1 in that order; going forward it collects the `patches` of cursor + 1 up to seq. If any of those entries is missing (trimmed by the cap) nothing changes and it returns false. Then one `applyPatches`, one `computeDirty` over all the patches, one `derive` and one `set` of `project`, `derived`, `history.cursor`, `change` and `saveStatus` "unsaved". `change.kind` is `undo` for a jump back and `redo` for a jump forward, because the consumers of `kind` (autosave, which saves on anything but `init` and `load`, and the plan and 3D views, which reset the camera only on `load`) must treat a jump as they treat undo and redo. `undo()` and `redo()` are `jump(cursor - 1)` and `jump(cursor + 1)`.
4. Keys: `handleKey` in `shortcuts.ts` calls `undo` or `redo` unless `isTyping`.

## Rules and invariants

- Project changes happen only through `commit`, `jump` (undo, redo and `jumpTo`) and `loadProject`.
- A recipe that changes nothing is not recorded.
- `seq` = cursor + 1. The log is linear, and `lastSeq` marks the tip.
- `describeEntry` diffs the project before and after the commit. Wall lengths are inner-face lengths, as typed in the panel, read from the room edges in `derived` (no room detection per commit) for the walls on the moved nodes (found through the memoised topology); when several walls changed, the one whose length changed most is the target. In centre-line mode (`DescribeContext.lengthMode`, read by `commit` from the device setting) the lengths are the centre-line lengths from the project nodes and the entry is marked `lengthMode: 'centre'`. The mode is recorded with the entry, so a row keeps meaning what it meant when it was made: `formatHistoryRow` reads "Length (centre line)" for such a row whatever the device shows now, and plain "Length" (room-side) otherwise. An object rotation is checked before its position. The fallback takes `before` from the inverse patch at the same path and `after` from the forward patch value; a missing value becomes `null`.
- A row never prints raw values or ids. A value the formatter does not understand, or a missing one, shows the action label instead.
- A row shows the target's current name while it exists (walls by the rooms on their faces, objects, rooms, openings by kind, and lamps by kind, such as "Pendant lamp") and the recorded `targetName` after it is gone.
- Rows are computed from the entry and a name map only; derived state is not recomputed per row.
- The cap drops the oldest entries from memory and from IndexedDB. After a trim the oldest reachable state is the one before the oldest kept entry, so `jumpTo` refuses anything lower and the Start row is hidden unless entry 1 is kept.
- A drag is one commit on release, so one undo step.

## Tests

- [store.test.ts](../../apps/web/src/store/store.test.ts) - "commit, undo and redo" (restores the exact document, redo-branch drop, journal rules, no-op, entry shape, 5,000 cap, load with cursor), "jumpTo" (back and forward across 5 steps equal repeated undo and redo with one `set`, bounds, redo branch kept until a commit, trimmed history, `canUndoAt`) and "mergeJournal".
- [history.test.ts](../../apps/web/src/store/history.test.ts) - `describeEntry` through real actions: walls (draw, inner length, centre-line length, thickness, grow, trim, move, delete), objects (add, move, elevation, swivel, lean, resize through parts, rename, locked, hidden, group, delete), openings, ceiling height, room rename, and the fallback.
- [historyFormat.test.ts](../../apps/web/src/store/historyFormat.test.ts) - row text for lengths, a centre-line length, angles, enums, booleans, strings, moves, adds and deletes, a followed rename, the label fallback, no JSON; time and day headings.
- [HistoryMenu.test.tsx](../../apps/web/src/app/HistoryMenu.test.tsx) - the button sits between Undo and Redo, rows are rendered only when open, newest first with the current one marked, details, time and day headers, a click jumps and closes, the 100-row limit, no Start row after a trim.
- [schema.test.ts](../../packages/schema/src/schema.test.ts) - an entry without `targetName` still parses.
- [history-menu.spec.ts](../../e2e/history-menu.spec.ts) - three commits, open the menu, jump to the oldest entry and back, and read the cursor through `getHistory`; a wall length change reads "Wall (...) · Length (400 cm → 410 cm)" with a time, also after a reload.
- [persistence.test.ts](../../apps/web/src/persistence/persistence.test.ts) - history load.
- [persistence.spec.ts](../../e2e/persistence.spec.ts) - undo survives a reload.
- [cabinet-resize.spec.ts](../../e2e/cabinet-resize.spec.ts) - a resize undoes in one step.

## Known gaps and decisions

- No history panel, search or per-entry revert (TECH_SPEC "Revert" and "Restore" decisions). The History menu only jumps to a point on the line; it has no filters or per-entry actions.
- Applying a material (labels "Set wall material", "Set room wall material", "Set floor material", "Set ceiling material", "Set object material", "Set part material") is one entry. The diff has no material field, so the row shows the action label. Library edits make no entry.
- Entries that describe no single field (a project rename, a sloped ceiling, a trim added from nothing, a multi-step edit the diff does not cover) show their action label.
- The cap trims rows instead of rolling them into snapshots; the `snapshots` table is unused.
- Undo and redo are not logged, but the PRD wants revert logged.
