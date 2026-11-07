# Feature docs

One doc per feature. Together with [architecture.md](../architecture.md) they are the single source
of truth for how the app is built. They describe what the code does, not what the PRD wishes.
Where the two differ, the doc says so under Known gaps and decisions.

The index of all feature docs is the table in [architecture.md](../architecture.md).

## Workflow rules

- `docs/features/<feature>.md` is the single source of truth for each feature, and
  `docs/architecture.md` is the source of truth for cross-cutting rules and the feature index.
- Before starting a task, read the feature docs it touches, and follow them.
- Any change that adds, changes or removes a feature's behaviour, data, flows, files or tests
  updates that feature's doc in the same PR.
- A new feature adds a new doc from the template below, plus a row in the `docs/architecture.md`
  index.
- The PR's Change list links every feature doc it updated.
- When code and doc disagree, fix the one that is wrong in the same PR. Never leave them diverged.

## Writing a doc

- Keep every heading from the template, in order. Write "None." under a heading with nothing to say.
- Link files with repo-relative links, such as `[actions.ts](../../apps/web/src/store/actions.ts)`.
  Name functions and components. Do not use line numbers: they drift.
- Link to the PRD instead of copying it. Say plainly where the code differs from it.
- Status is one of `Built`, `Partial` or `Not built`.
- `pnpm docs-check` (also run by `pnpm check` and CI) verifies the headings, the links and the
  index. It cannot tell whether the content is true, so check that in review.

## Template

```markdown
# <Feature name>

Status: Built | Partial | Not built. PRD: <section link into docs/PRD.md>. Related: <links to other feature docs>.

## Purpose

What it does for the user, in plain language. Where the code differs from the PRD, say so here.

## Data model

Schema types and fields (packages/schema), store slices, and anything persisted, with file links.

## Code map

Files grouped by package (schema, geometry, units, web store, web UI, workers), one line each on their role. Use repo-relative links like [actions.ts](../../apps/web/src/store/actions.ts). Name functions and components. Do NOT use line numbers: they drift.

## Key flows

Numbered call paths from user action to commit and render, naming the functions.

## Rules and invariants

What the code enforces and what every change must keep true.

## Tests

Unit, component and e2e files that cover it, linked.

## Known gaps and decisions

Debt, PRD mismatches and open decisions.
```
