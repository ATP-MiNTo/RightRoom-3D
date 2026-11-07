# History

Status: Partial. PRD: [History log](../PRD.md#history-variants-and-export). Related: [projects-and-persistence.md](projects-and-persistence.md), [app-shell.md](app-shell.md), [derived-state-and-workers.md](derived-state-and-workers.md).

## Purpose

Every commit records an entry in a linear log, so the user can undo and redo with Ctrl/Cmd+Z, Ctrl+Shift+Z, Ctrl+Y or the toolbar buttons. The log and its cursor are saved, so undo works after a reload. A commit after an undo drops the redo branch.

Differences from the PRD: there is no History panel (no day grouping, no per-entry revert, no restore-to-point). Labels are fixed strings chosen by callers ("Draw wall", "Change wall length"), not the PRD format `Sofa · Color (#ffffff → #006994)`. The values needed for that format (`field`, `before`, `after`) are stored in each entry. Undo and redo are not logged.

## Data model

- `HistoryEntry` in [types.ts](../../packages/schema/src/types.ts): `projectId`, `seq`, `at`, `label`, `targetKind`, `targetId`, `field`, `before`, `after`, `patches`, `inverse`. `HistoryTargetKind` is object, part, wall, opening, ceiling, room, node or project. Validated by `historyEntrySchema` and `patchSchema` in [zod.ts](../../packages/schema/src/zod.ts).
- Store: `history {entries, cursor, lastSeq}`, `change {version, dirty, at, kind}` with kind `init`, `commit`, `undo`, `redo` or `load`, and `journal {puts, deleteAfter}` in [projectStore.ts](../../apps/web/src/store/projectStore.ts).
- IndexedDB: table `history` keyed `[projectId+seq]`; the cursor is in `meta` as `cursor:<projectId>`.

## Code map

Schema:

- [types.ts](../../packages/schema/src/types.ts), [zod.ts](../../packages/schema/src/zod.ts) - entry types and validation.

Web store:

- [projectStore.ts](../../apps/web/src/store/projectStore.ts) - `commit`, `undo`, `redo`, internal `step`.
- [history.ts](../../apps/web/src/store/history.ts) - `HISTORY_CAP` (5,000), `describeEntry`, `primaryPatch`: derive the target and before/after from patches.
- [journal.ts](../../apps/web/src/store/journal.ts) - `Journal`, `freshJournal`, `mergeJournal`: pending writes, keeping the lowest truncation point.

Web UI:

- [shortcuts.ts](../../apps/web/src/app/shortcuts.ts) - undo and redo keys, ignored while typing.
- [Toolbar.tsx](../../apps/web/src/app/Toolbar.tsx) - Undo and Redo buttons; enabled from `cursor` and `lastSeq`.
- [testHooks.ts](../../apps/web/src/app/testHooks.ts) - `getHistory` (E2E builds only).

Persistence:

- [autosave.ts](../../apps/web/src/persistence/autosave.ts), [load.ts](../../apps/web/src/persistence/load.ts), [db.ts](../../apps/web/src/persistence/db.ts) - write and restore entries and the cursor.

## Key flows

1. `commit(label, recipe, opts)`: `produceWithPatches` (with `reconcile` appended when structural) -> no patches means return false -> `computeDirty` -> `describeEntry` -> drop the redo branch -> cap at 5,000 -> set `project`, `derived` (via `derive`), `history`, `journal`, `change` (version + 1, kind `commit`) and `saveStatus` "unsaved". With `{ record: false }` the commit stops after `computeDirty`: it sets `project`, `derived`, `change` and `saveStatus` only, with no entry, no journal row and no redo truncation (used by the open-time library sync, see [library.md](library.md)).
2. Undo: `undo()` -> `step(-1)`: `applyPatches` with the entry's `inverse` at the cursor, cursor - 1. Redo applies `patches` at cursor + 1. Both run `computeDirty` and `derive` and bump `change` with kind `undo` or `redo`. Neither adds an entry.
3. Keys: `handleKey` in `shortcuts.ts` calls `undo` or `redo` unless `isTyping`.

## Rules and invariants

- Project changes happen only through `commit`, `step` (undo/redo) and `loadProject`.
- A recipe that changes nothing is not recorded.
- `seq` = cursor + 1. The log is linear, and `lastSeq` marks the tip.
- `describeEntry` takes `before` from the inverse patch at the same path and `after` from the forward patch value; a missing value becomes `null`.
- The cap drops the oldest entries from memory and from IndexedDB.
- A drag is one commit on release, so one undo step.

## Tests

- [store.test.ts](../../apps/web/src/store/store.test.ts) - "commit, undo and redo" (restores the exact document, redo-branch drop, journal rules, no-op, entry shape, 5,000 cap, load with cursor) and "mergeJournal".
- [persistence.test.ts](../../apps/web/src/persistence/persistence.test.ts) - history load.
- [persistence.spec.ts](../../e2e/persistence.spec.ts) - undo survives a reload.
- [cabinet-resize.spec.ts](../../e2e/cabinet-resize.spec.ts) - a resize undoes in one step.

## Known gaps and decisions

- No history panel, search, day grouping, per-entry revert or restore (TECH_SPEC "Revert" and "Restore" decisions).
- Labels are static strings, so entries do not follow renamed objects.
- The cap trims rows instead of rolling them into snapshots; the `snapshots` table is unused.
- Undo and redo are not logged, but the PRD wants revert logged.
