# Milestones

The delivery order from [PRD.md](PRD.md) ("Milestones, open questions and risks"). Each milestone
ends with a usable build. No dates are set. The same milestones exist as
[GitHub milestones](https://github.com/ATP-MiNTo/RightRoom-3D/milestones), so a PR is assigned to one
and names it in its Overview.

The PRD defines the scope of each milestone. The feature docs in [features/](features/README.md) say
what is built today, and [architecture.md](architecture.md) holds the feature index.

| Milestone                        | Scope                                                                                                                                | Feature docs                                                                                                                                                                                                                                                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1 Room shell                    | Floor plan with shared walls, doors and windows, columns, beams, skirting, flat ceiling sections, 3D extrusion, save and load.      | [walls](features/walls.md), [rooms](features/rooms.md), [openings](features/openings.md), [ceilings-and-bulkheads](features/ceilings-and-bulkheads.md), [wall-snapping](features/wall-snapping.md), [plan-view](features/plan-view.md), [viewport-3d](features/viewport-3d.md), [projects-and-persistence](features/projects-and-persistence.md) |
| M2 Objects                       | Parametric parts with resize rules, multi-select and grouping, placement helpers with toggles, GLB import with real-size scaling.   | [objects](features/objects.md), [object-snapping](features/object-snapping.md), [items-panel](features/items-panel.md), [glb-import](features/glb-import.md)                                                                                                                                                                  |
| M3 Materials                     | Upload, calibration popup, colour fill, material library.                                                                            | None yet. Add a doc per feature as it is built.                                                                                                                                                                                                                                                                              |
| M4 Lighting                      | Sources, presets, real sun and moon path, global mood, cameras, quality slider 1 to 5.                                               | [environment-lighting](features/environment-lighting.md)                                                                                                                                                                                                                                                                     |
| M5 History, variants and polish  | History log, room variants with compare, item library, project zip export, PNG and plan export, offline install, performance pass. Phase 1 release. | [history](features/history.md), [library](features/library.md)                                                                                                                                                                                                                                                               |
| M6 Photo-to-3D                   | Benchmark 2 to 3 candidate models on 5 real furniture photos on the 8 GB GPU, then the Docker converter, Tailscale access, background cut-out, reference sizing and review screen. Phase 2 release. | None yet.                                                                                                                                                                                                                                                                                                                    |
| v2                               | Angled walls and sloped ceilings.                                                                                                    | None yet.                                                                                                                                                                                                                                                                                                                    |

## Using milestones in PRs

- Assign every PR to the GitHub milestone it belongs to.
- Start the PR Overview with the milestone name, for example `Milestone: M3 Materials`, and link
  the feature docs the PR updates.
- A fix or polish PR for finished work uses the milestone of the feature it touches.
- A milestone is closed on GitHub when its scope is built and its feature docs read Built, or
  Partial with the remaining gaps accepted.
- Changing a milestone's scope means changing the PRD, this file and the GitHub milestone
  description together.
