# Room Planner 3D — Tech Spec

Nov 6, 2026 · Companion doc: [PRD.md](PRD.md)

How to build what [PRD.md](PRD.md) describes: a React + React Three Fiber static web app in phase 1, plus a Python converter service on the owner's PC in phase 2.

## Stack and key decisions

The app is TypeScript end to end in the browser, with heavy work (geometry, image processing, compression) moved off the main thread into Web Workers.

| Layer | Choice | Why |
| --- | --- | --- |
| Language | TypeScript (strict) | Typed schemas shared by app, workers and file format |
| Build | Vite + pnpm workspaces | Fast dev server, simple static output |
| UI | React 19, Radix UI primitives, CSS modules | Accessible components without a heavy design system |
| 3D | three.js via React Three Fiber, drei helpers | Largest 3D web ecosystem; declarative scene |
| Post-processing | pmndrs postprocessing + n8ao + a hand-written reflection pass, in a lazy chunk | Screen-space ambient occlusion and FXAA or SMAA from quality 3, screen-space reflections at 4 and 5; levels 1 and 2 never load it |
| 2D plan | SVG rendered by React | Crisp at any zoom, easy hit-testing, text labels |
| State | Zustand + Immer patches | Small, fast selectors; patches give undo/redo for free |
| Geometry | Custom wall/ceiling code + three-bvh-csg for openings | Exact control over mm geometry; CSG only where needed |
| Image processing | Web Worker + OffscreenCanvas + WebGL shaders | Calibration runs in real time without blocking the UI |
| Texture compression | KTX2 / Basis Universal (encoded in a worker) | 4–8× less GPU memory than raw images |
| Storage | IndexedDB via Dexie | Large binary assets, transactions, versioned migrations |
| Offline | vite-plugin-pwa (Workbox) | Installable, works offline after first load |
| Testing | Vitest, Testing Library, Playwright | Unit, component and end-to-end in one toolchain |
| Converter (phase 2) | Python 3.12, FastAPI, PyTorch | Native home of open-source image-to-3D models |

**Units rule.** All lengths are stored as integer millimetres (`Mm = number`, integer-checked). Converted to metres only at the three.js boundary (1 unit = 1 m). Display formatting (cm, m) happens only in the UI layer. Metric only in v1; imperial can be added later without data changes.

## Repo structure, CI and deploy

One monorepo holds the web app, shared packages and the phase 2 converter; every merge to `main` deploys the app to the static host automatically.

```
room-planner/
  apps/
    web/                 # React app (Vite)
      src/
        app/             # shell, routing, toolbar, settings
        plan2d/          # SVG plan editor
        viewport3d/      # R3F scene, cameras, gizmos
        objects/         # parametric parts, import, library UI
        materials/       # calibration popup UI
        lighting/        # sources, presets, quality levels
        store/           # Zustand slices, undo/redo
        persistence/     # Dexie DB, autosave, export/import
        workers/         # geometry, image, compression workers
  packages/
    schema/              # TypeScript types + zod validators + migrations
    geometry/            # pure wall/ceiling/opening math (no three.js)
    units/               # mm helpers, parsing, formatting
  services/
    converter/           # Phase 2: FastAPI image-to-3D service
  e2e/                   # Playwright tests
  CLAUDE.md              # project context for contributors and agents
```

**Branching and commits.** Branches follow `[type]/[TICKET]-[title-in-kebab-case]`; commits follow Conventional Commits; PRs use the team template (issue, Overview, Change, Note).

**CI (GitHub Actions)** — on every PR:

1. Install with pnpm (cached).
2. Typecheck (`tsc --noEmit`) and lint (ESLint + Prettier check).
3. Unit and component tests (Vitest) with coverage report.
4. Build the web app; fail if the main bundle exceeds 800 KB gzipped.
5. Playwright end-to-end tests on Chromium against the build.
6. Converter: `ruff` lint and `pytest` (CPU-only, model mocked).

**Deploy.** On merge to `main`, the web build is published to Cloudflare Pages (preview URL per PR, production on `main`). The converter is never deployed by CI; it is installed manually on the owner's PC.

## Module architecture

UI components never change the scene directly: they dispatch actions to one store, and every resulting patch fans out to history and storage, to the workers that rebuild meshes and textures, and (phase 2) to the converter client.

```mermaid
flowchart TB
  subgraph ui["UI layer (React)"]
    plan["2D plan editor<br/>SVG, snapping"]
    view["3D viewport<br/>R3F, cameras"]
    cal["Calibration popup<br/>live shader preview"]
    panels["Panels<br/>parts tree, history"]
  end
  store["Store (Zustand + Immer)<br/>scene model in mm; emits patches"]
  hist["History log + autosave<br/>every change, named by ID<br/>undo survives reload"]
  work["Web Workers<br/>geometry, calibration,<br/>KTX2 compression"]
  client["Converter client<br/>job queue, status polling<br/>review screen"]
  db["IndexedDB (Dexie)<br/>projects, assets, history"]
  rend["three.js renderer<br/>quality levels 1 to 5"]
  pc["PC converter (phase 2)<br/>Tailscale HTTPS, token"]
  ui -- actions --> store
  store --> hist --> db
  store --> work --> rend
  store --> client --> pc
```

Only entities named in a patch are rebuilt or re-saved, which keeps edits fast in a 300-object project.

## Data schemas and file format

The scene is a normalized document: entities live in flat maps keyed by ID and reference each other by ID, so edits touch one record and selectors never scan nested trees.

```ts
type Mm = number;            // integer millimetres
type Id = string;            // nanoid
type Vec2 = { x: Mm; y: Mm };
type Vec3 = { x: Mm; y: Mm; z: Mm };
type Rot3 = { x: number; y: number; z: number }; // degrees

interface Project {
  schemaVersion: number;
  id: Id; name: string; units: 'metric';
  site: { lat: number; lng: number; northDeg: number; dateTime: string };
  levels: Record<Id, Level>;              // v1: exactly one
  nodes: Record<Id, WallNode>;
  walls: Record<Id, Wall>;
  rooms: Record<Id, Room>;
  openings: Record<Id, Opening>;
  ceilings: Record<Id, CeilingSection>;
  variants: Record<Id, RoomVariant>;
  objects: Record<Id, SceneObject>;
  parts: Record<Id, Part>;
  lights: Record<Id, LightSource>;
  environment: { mood: 'day' | 'evening' | 'night' };
}

interface Level { id: Id; name: string; elevation: Mm }
interface WallNode { id: Id; levelId: Id; pos: Vec2 }

interface WallFace { materialId?: Id;
  skirting?: { height: Mm; depth: Mm; materialId?: Id };
  crown?: { height: Mm; depth: Mm; materialId?: Id } }

interface Wall {
  id: Id; levelId: Id;
  startNodeId: Id; endNodeId: Id; thickness: Mm;
  faces: { left: WallFace; right: WallFace };
}

// Rooms are derived from the wall graph; stored to keep names and variants stable.
interface Room { id: Id; levelId: Id; name: string; wallIds: Id[];
  variantIds: Id[]; activeVariantId: Id }

interface RoomVariant { id: Id; roomId: Id; name: string;
  floorMaterialId?: Id; faceMaterials: Record<string, Id> } // key: `${wallId}:${side}`

type OpeningKind = 'swingDoor' | 'slidingDoor' | 'doubleDoor' | 'fixedWindow' | 'casementWindow' | 'slidingWindow';
interface Opening {
  id: Id; wallId: Id; kind: OpeningKind;
  offset: Mm; width: Mm; height: Mm; sill: Mm;
  frame: { depth: Mm; width: Mm };
  hinge?: 'left' | 'right'; swing?: 'in' | 'out';
}

type CeilingShape =
  | { kind: 'flat'; height: Mm }
  | { kind: 'plane'; points: [Vec3, Vec3, Vec3] }; // v2

interface CeilingSection { id: Id; levelId: Id; polygon: Vec2[]; shape: CeilingShape; materialId?: Id }

interface SceneObject {
  id: Id; name: string; roomId: Id; variantId: Id;
  kind: 'furniture' | 'column' | 'beam' | 'platform';
  position: Vec3; rotation: Rot3;
  partIds: Id[]; groupId?: Id;
  libraryItemId?: Id; linkMode?: 'linked' | 'detached';
  clearance?: { front: Mm; back: Mm; left: Mm; right: Mm };
  includeInPlanExport: boolean;
  locked: boolean; hidden: boolean;
}

type PartShape =
  | { kind: 'box'; size: Vec3 }
  | { kind: 'cylinder'; radius: Mm; height: Mm }
  | { kind: 'lshape'; size: Vec3; cut: Vec2 }
  | { kind: 'wedge'; size: Vec3 }
  | { kind: 'mesh'; assetId: Id; size: Vec3 }; // imported or photo-to-3D

type AxisRule = { mode: 'stretch' | 'fixed'; anchor: 'min' | 'center' | 'max' };
interface Part { id: Id; objectId: Id; name: string; shape: PartShape;
  position: Vec3; rotation: Rot3; materialId?: Id;
  resize: { x: AxisRule; y: AxisRule; z: AxisRule }; splitGroup?: string }

type TempPreset = 'warm' | 'day' | 'coolDay' | 'moon';
interface LightSource {
  id: Id; variantId?: Id;   // window sources belong to the shell, lamps to a variant
  kind: 'window' | 'ceiling' | 'pendant' | 'wall' | 'floor' | 'table' | 'spot' | 'strip';
  roomId: Id; position: Vec3; direction?: Rot3; openingId?: Id;
  preset: TempPreset | 'custom'; kelvin: number;
  lumens: number;           // luminous output, whole lm, 50..20000 (schema 2; schema 1 had brightness 0..1)
  beamAngle?: number; tilt?: number; length?: number; yaw?: number; on: boolean; // tilt: spot only; length: strip only
}

interface Material {
  id: Id; name: string;
  source: { kind: 'photo'; originalAssetId: Id; albedoAssetId: Id; normalAssetId?: Id;
            realSize: { w: Mm; h: Mm }; tiling: 'repeat' | 'mirror' | 'stretch';
            calibration: CalibrationSettings }
        | { kind: 'color'; hex: string };
  roughness: number; // three.js convention: 0 glossy .. 1 matte
}

interface Asset { id: Id; mime: string; bytes: number; hash: string } // blob stored separately
```

All types have matching zod validators in `packages/schema`, used on file import and when reading from IndexedDB.

**Project file (`.roomplan`).** A zip containing `project.json` (the `Project` above), `library.json` (items and materials used), and `assets/<hash>.<ext>` for every binary. Assets are content-addressed by SHA-256, so the same texture used in 10 places is stored once. On open, `schemaVersion` runs forward migrations in order; older app versions refuse newer files with a clear message.

## Geometry

v1 builds a single-level floor plan of orthogonal, shared walls with flat ceiling sections; angled walls and sloped ceilings arrive in v2 without a file migration.

**Scope by version**

| Feature | v1 | v2 |
| --- | --- | --- |
| Floor plan with multiple rooms and shared walls | Yes | Yes |
| Wall angles | 90° only | Any angle |
| Ceiling sections | Flat, any number of heights | + single slope and multi-pitch planes |
| Levels | One (every entity carries `levelId`) | Multiple storeys |
| Floor | One flat height; platforms are objects | Same |
| Columns, beams | Yes | Yes |
| Skirting, crown moulding | Yes | Yes |
| Niches, curved walls | No | Not planned |

**Wall graph.** Walls form a planar graph: `Node { id, pos: Vec2 }` and `Wall { startNodeId, endNodeId, thickness, … }`. Moving a node moves every wall attached to it, so shared walls stay joined. Rooms are detected automatically as the closed faces of the graph (half-edge traversal), so drawing a dividing wall splits one room into two. Each wall has two faces (`side: 'left' | 'right'`), each with its own material and skirting/crown settings.

**Measured line.** Typed lengths are the inner (room-side) face. The wall's centre line is derived: offset outward by `thickness / 2`. For a wall shared by two rooms, the face of the room being edited is the reference.

**Mesh build (geometry worker).**

1. Offset each wall's centre line by ±thickness/2 and resolve corner joints by intersecting adjacent offset lines (mitred joints, T-joints for walls ending on another wall).
2. Extrude the wall footprint to the height of the ceiling section above it; where one wall spans two sections, it is split at the section boundary and each piece gets its own height. The step between two flat sections becomes a vertical face (bulkhead).
3. Cut openings as rectangular holes directly in the wall's face polygons (no general CSG needed for orthogonal walls).
4. Floors and ceilings: triangulate each room/section polygon (earcut).
5. Generate UVs in real-world metres (1 UV unit = 1 m) so materials tile at true size.
6. Return typed arrays to the main thread as transferables; only walls whose inputs changed are rebuilt (dirty set keyed by wall ID).

**Openings.** Types: swing door (hinge left/right, opens in/out), sliding door, double door, fixed window, casement window, sliding window. Each has width, height, sill, offset from the wall start node, frame depth and frame width. 2D shows the swing arc; arcs feed collision checks so furniture blocking a door is flagged. 3D builds a simple frame, leaf/sash and glass from parameters.

**Columns and beams.** Special parametric objects: a column snaps to wall faces or corners and runs floor to ceiling; a beam snaps to the ceiling and spans between walls. Both are included in collision checks and can take materials.

**Skirting and crown moulding.** Per wall face: height, depth, material, on/off. Generated as a profile swept along the face, broken at openings (doors interrupt skirting; windows don't).

## Objects

Objects are groups of parts with per-axis resize rules, placed with toggleable snapping helpers; only GLB/glTF is imported in v1.

**Selection**

- Click selects the whole object; double-click drills into the part under the cursor; Esc steps back up. A parts tree panel mirrors the hierarchy for precise picking.
- Ctrl/Cmd + click adds or removes objects (or parts, when drilled in) from the selection; drag a box in 2D to select many.
- Ctrl/Cmd + G groups selected objects into a new object; Ctrl/Cmd + Shift + G ungroups. Groups can nest one level (group of objects), parts never nest.
- A multi-selection moves, rotates, duplicates, aligns and deletes as one unit.

**Resize rules.** Each part stores, per axis (x, y, z), a rule:

```ts
type AxisRule = { mode: 'stretch' | 'fixed'; anchor: 'min' | 'center' | 'max' };
interface Part { /* … */ resize: { x: AxisRule; y: AxisRule; z: AxisRule } }
```

When the object's bounding box changes, `stretch` parts scale with it; `fixed` parts keep their size and stay attached to their anchor side. Equal-width siblings (e.g. two doors) can be marked as a split group that divides the stretched width evenly. Resolution is a pure function in `packages/geometry` and is unit-tested.

**Placement helpers** — each has its own toolbar toggle and shortcut, plus Alt held while dragging disables all of them temporarily. States are saved per device.

| Helper | Behaviour | Default |
| --- | --- | --- |
| Surface snap | Flush to wall faces, rests on floor, stacks on top of objects | On |
| Edge snap | Edges snap to neighbouring objects' edges within 2 cm | On |
| Alignment guides | Guide lines when edges or centres align with objects or wall centres | On |
| Grid snap | Positions round to 1 / 5 / 10 cm | On, 1 cm |
| Clearance zones | Required free space per object (e.g. 60 cm in front of a wardrobe), shown as a hatched area and flagged on overlap | On |
| Collision warning | Red outline when objects, walls, door swings or clearance zones overlap | On |

Snapping and collision use a bounding-volume hierarchy (three-mesh-bvh) rebuilt only for objects that moved, so a drag checks nearby candidates instead of every object (no O(n²) scan per frame).

**Import (GLB / glTF only in v1).**

1. Load in a worker with GLTFLoader; read real bounds.
2. Ask the user for real W × D × H (or one dimension + keep ratio); compute scale.
3. If triangles > 100k, offer simplification (meshoptimizer) to a target count.
4. Compress embedded textures to KTX2; store mesh as a content-addressed asset.
5. Create an object with one `mesh` part, or one part per top-level node so imported furniture can still be edited per part.

OBJ, FBX, USDZ and STL are out of scope for v1; users convert them to GLB first (e.g. with Blender).

**Library.** Saving an object stores its parts, resize rules and materials as a library item. Placed copies are `linked` (edits to the item propagate) or `detached`. Propagation updates only copies whose `libraryItemId` matches, through one batched store update.

**Export.** A Save / Export button writes the whole project as a `.roomplan` zip (format in Data schemas): project config, library items, materials with calibration settings, and every asset, so the work can move to another machine or tool. Import accepts the same zip.

## Texture calibration

Calibration is a fixed sequence of GPU shader passes in a worker, previewed live at 1024 px and baked once at full size on Save; light is calibrated manually against a neutral reference, which is accurate enough for the proof-of-concept stage.

**Pipeline (in order)**

| Step | User input | Implementation |
| --- | --- | --- |
| 1. Perspective | Drag 4 corners onto the material | Solve a 3×3 homography from the 4 point pairs; resample with bilinear filtering in a fragment shader |
| 2. Scale | Real size of the flattened area (W × H in cm) or a line over a known length | Stored as `realSize`; drives UV repeat (1 UV unit = 1 m) |
| 3. Neutral light | Eyedropper on an area that is white or grey in reality; exposure slider | Per-channel gain so the picked area becomes neutral grey (removes colour cast), then exposure scale |
| 4. Even out (optional) | Strength slider, default 0 | Divide by a heavily blurred copy of the luminance to flatten large brightness gradients |
| 5. Hue / saturation | Sliders | HSV adjust in shader |
| 6. Seamless | On/off, blend width | Offset by half, cross-fade a band across the seams, offset back |
| 7. Relief | Strength slider | Normal map from luminance height via Sobel filter |
| 8. Roughness | Matte ↔ gloss slider | Single scalar on the material, no map |

**Outputs.** Albedo (sRGB) and optional normal map, each compressed to KTX2 in a worker. Original photo and all slider values are stored, so reopening calibration re-runs the pipeline from the original.

**GPU texture size by quality level.** 1 → 512 px, 2 → 1024, 3 → 2048, 4 → 2048, 5 → 4096 (long side). Mip levels are generated once; switching level picks a mip, so no re-encoding. Normal maps are skipped at levels 1–2.

**Colour fill.** A material can be a solid colour (hex/RGB picker) with roughness, used for painted walls; it needs no photo.

**Library.** Starts empty; contains only the user's calibrated materials.

**Accuracy note.** Manual neutral calibration fixes colour cast and overall brightness, but not hard shadows or glare in the photo. Users should photograph materials in even, indirect light. AI de-lighting via the converter is a possible later upgrade.

## Rendering and lighting

The renderer is three.js physically based rendering in linear colour space with ACES tone mapping; each quality level is a fixed preset of shadow, effect and resolution settings, and the sun and moon follow their real path for the project's location.

**Cameras**

- Orbit (default), top-down orthographic, and walk mode (WASD + mouse look, eye height default 160 cm, collision with walls).
- Camera switches animate over 300 ms; walk mode starts at the clicked floor point.

**Lights**

- Lamp sources map to three.js lights: ceiling/table/floor/wall → PointLight, pendant/spot → SpotLight with beam angle, LED strip → RectAreaLight.
- Kelvin → linear RGB via a precomputed blackbody lookup table (1800–10000 K, 100 K steps). Moon preset = 4100 K multiplied by a blue tint and 0.02 brightness.
- Global mood scales ambient (HemisphereLight) and environment intensity: day 1.0, evening 0.25, night 0.02.

**Sun and moon path.** Project settings hold latitude/longitude (entered or picked from a short built-in city list, no network), the plan's north angle, and date/time. Sun and moon positions come from the suncalc library. A DirectionalLight casts through window openings; window sources are tied to their opening, and their brightness is derived from sun or moon elevation. A time slider in the toolbar scrubs the day.

**Quality levels**

| Level | Pixel ratio | Shadow lights | Shadow map | Effects | GPU textures |
| --- | --- | --- | --- | --- | --- |
| 1 | 0.5 | 1 | 512, hard | None | 512 px |
| 2 | 0.75 | 2 | 1024, PCF | None | 1024 px |
| 3 | 1.0 | 4 | 2048, PCF soft | Screen-space AO (low: half resolution), FXAA | 2048 px |
| 4 | 1.0 | 8 | 2048, PCF soft | SSAO, screen-space reflections (half resolution), SMAA | 2048 px |
| 5 | 1.0+ | All | 4096 | Progressive path tracing (three-gpu-pathtracer), still image only | 4096 px |

Shadow-casting lights are chosen each frame by contribution (brightness ÷ distance² to camera target); ties keep the previous choice to avoid flicker. Rendering is on-demand (`frameloop="demand"`): the scene redraws only when something changes, so an idle app uses almost no GPU. An adaptive guard drops one level if average frame time exceeds 50 ms for 2 s, and shows a notice.

**Export**

- PNG screenshot of the current view at 1920×1080, 3840×2160 or custom size, rendered offscreen. At level 5 it accumulates path-traced samples until a sample target is reached, with a progress bar.
- 2D floor plan export as PNG and PDF (A4/A3, chosen scale such as 1:50), with every wall dimension, opening and object outline labelled.

## Storage, history and variants

Every change is an Immer patch that is autosaved, logged to a persistent human-readable history, and undoable; each room can hold several design variants compared with an opacity slider.

**IndexedDB layout (Dexie)**

| Table | Key | Contents |
| --- | --- | --- |
| projects | id | Project document (JSON) |
| assets | hash | Blobs: photos, KTX2 textures, meshes |
| library | id | Library items and materials |
| history | [projectId, seq] | History entries (below) |
| snapshots | id | Full project copies for periodic checkpoints |
| meta | key | Settings, last export date, storage stats |

**Autosave.** Patches are applied to the store immediately and flushed to IndexedDB in one transaction per 500 ms of quiet (debounced), not one write per mouse-move. A drag produces one history entry, committed on mouse-up.

**History log.** A panel lists every change, newest first, grouped by day like browser history, searchable and filterable by room or object.

```ts
interface HistoryEntry {
  seq: number; at: string;          // ISO time
  targetKind: 'object' | 'part' | 'wall' | 'opening' | 'ceiling' | 'light' | 'material' | 'room';
  targetId: Id;                     // name resolved at display time, so renames show the current name
  field: string;                    // e.g. 'material.color', 'size.x', 'position'
  before: unknown; after: unknown;  // e.g. '#ffffff' -> '#006994'
  patches: Patch[]; inverse: Patch[];
}
```

- Display: `Sofa · Color (#ffffff → #006994)`, `Bedroom wall 3 · Length (400 cm → 420 cm)`. A rename itself is logged as `Name (Sofa → Grey sofa)`; older entries then show the new name, with the old one on hover.
- Deleted targets keep their last name in the entry so the log still reads correctly.
- Undo/redo (Ctrl/Cmd + Z / Shift + Z) walks the same log using `inverse` patches and survives reloads. The log is capped at 5,000 entries per project; older ones roll into a snapshot.

**Room design variants**

- Each room has one or more variants (Design A, B, …). The room shell (walls, openings, ceilings) is shared; objects, lights and room-surface materials belong to a variant.
- Switching the active variant is one click per room, independent of other rooms.
- Compare mode: pick two variants of the same room; the second renders over the first with an opacity slider (0–100%), in both 2D and 3D. Implemented as two object sets in the scene, the overlay set using transparent materials with depth write off.
- Schema change: `Room.variantIds: Id[]`, `Room.activeVariantId`, and `variantId` on `SceneObject` and `LightSource`.

**Plan export flag.** `SceneObject.includeInPlanExport: boolean` (checkbox on every object, default on). The 2D plan export draws only ticked objects.

**Backup protection.** Request `navigator.storage.persist()` on first save; show usage in settings via `navigator.storage.estimate()`; warn at 80% of quota; remind to export a `.roomplan` backup when the last export is older than 7 days.

## Converter (phase 2)

The converter is a FastAPI service in a Docker container on the owner's Windows PC (8 GB NVIDIA GPU), reached only over a Tailscale private network; it makes a fast draft mesh in under a minute and an optional high-quality mesh later.

**Host setup**

- Windows + WSL2 + Docker Desktop with NVIDIA GPU support; container set to restart automatically, so it runs whenever the PC is on.
- Tailscale installed on the PC and every client device. The container listens on the PC's Tailscale address only; `tailscale serve` provides HTTPS with a valid certificate (`https://<pc-name>.<tailnet>.ts.net`), so the static site can call it without mixed-content errors. No router ports are opened.
- Every request also needs a bearer token (generated on first run, pasted into the app's settings once).

**Pipeline per job**

1. Receive 1 main photo + up to 4 extra angles (JPEG/PNG/WebP, ≤ 12 MB each).
2. Background removal (rembg / BiRefNet). Masks are returned to the app for preview; the user can brush corrections and resubmit the mask.
3. Draft mesh with a fast single-image model (target < 60 s).
4. Optional HQ pass on request with a heavier model using all angles where the model supports it (expected 10–15 min on 8 GB with memory offloading).
5. Post-process: center, simplify to ≤ 100k triangles (draft ≤ 30k), bake texture to 2048 px, export GLB.
6. Size estimate from the reference object whose 4 corners the user tapped (A4 sheet or credit card), else bounding-box ratio only.

**Model choice.** Models sit behind an adapter (`generate(images, mask, quality) -> mesh`), so they can be swapped without API changes. Candidates that run on 8 GB, to be benchmarked on the owner's photos before choosing:

| Role | Candidate | Notes |
| --- | --- | --- |
| Draft | TripoSR | Very fast, light VRAM; rough single-image meshes |
| Draft / mid | InstantMesh | Generates views internally, around 8 GB |
| HQ | TRELLIS.2 low-VRAM community build | High detail; reported around 13 min per asset on an RTX 3060 |

One GPU job runs at a time; others wait in a FIFO queue persisted to disk, so a container restart doesn't lose jobs.

**API contract** (all JSON except uploads/downloads; `Authorization: Bearer <token>` on every call)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/v1/health` | Status, GPU name, VRAM, queue length, model versions |
| POST | `/v1/jobs` | Multipart upload of photos + options `{ quality: 'draft', referenceObject? }` → `{ jobId }` |
| GET | `/v1/jobs/{id}` | `{ state: 'queued' \| 'masking' \| 'awaiting_mask' \| 'generating' \| 'done' \| 'failed', progress, error? }` |
| GET | `/v1/jobs/{id}/mask` | Cut-out preview PNG per photo |
| PUT | `/v1/jobs/{id}/mask` | Corrected masks; job continues |
| POST | `/v1/jobs/{id}/hq` | Queue the high-quality pass for an accepted draft |
| GET | `/v1/jobs/{id}/result` | GLB + `{ estimatedSize?: {w,d,h} (mm), triangles }` |
| DELETE | `/v1/jobs/{id}` | Remove job and files from the PC |

The app polls status every 2 s while a job is active (one request for all active jobs via `GET /v1/jobs?ids=…`, not one per job). Results and photos are deleted from the PC after download or after 24 h.

**App side**

- Settings: converter URL, token, test-connection button, online/GPU-busy indicator.
- Photos taken while the converter is offline are queued in IndexedDB and uploaded when it comes back.
- Review screen before saving: rotate upright, set front direction, accept the estimated size or type exact W × D × H (typed always wins), then Accept, Retry, or Discard. Accepted results go through the normal import steps (KTX2 textures, content-addressed asset) into the library.

## Performance budgets and testing

The reference project is home-size (10 rooms, 300 objects, 1 GB of assets), tested on a Windows PC with an NVIDIA GPU, an Apple Silicon MacBook, and a phone or tablet.

**Budgets**

| Metric | Windows + NVIDIA | MacBook (Apple Silicon) | Phone / tablet |
| --- | --- | --- | --- |
| Default quality level | 4 | 3 | 1–2 |
| Frame rate while orbiting | ≥ 60 fps | ≥ 60 fps | ≥ 30 fps |
| Wall edit → 3D updated | ≤ 100 ms | ≤ 100 ms | ≤ 250 ms |
| Open reference project | ≤ 2 s | ≤ 3 s | ≤ 6 s |
| GPU memory | ≤ 1.5 GB | ≤ 1 GB | ≤ 400 MB |
| Draw calls per frame | ≤ 500 | ≤ 500 | ≤ 200 |

**How the budgets are met**

- Repeated library items render with InstancedMesh (one draw call per item type per material).
- Static room geometry per room is merged into one mesh per material.
- Textures stream in by distance: far rooms load the lowest mip first.
- Selectors subscribe to single entities by ID; a property change re-renders only that object's component, never the whole scene list.
- Geometry rebuilds touch only the dirty set; no full-scene rebuild on edit.
- Asset reads batch by hash in one IndexedDB transaction when opening a project (no per-object read loop).

**Testing**

| Layer | Tool | Scope | Gate |
| --- | --- | --- | --- |
| Unit | Vitest | `packages/geometry`, `units`, `schema` (validators, migrations), resize rules, history diffing, Kelvin table | ≥ 90% line coverage, required in CI |
| Component | Vitest + Testing Library | Calibration popup, parts tree, history panel, toolbar toggles | Key states covered |
| End to end | Playwright | Draw a 2-room plan → place and resize an object → calibrate a texture → switch variant → export `.roomplan` → re-import and compare | Must pass on every PR |
| Visual | Playwright screenshots | Reference scene at quality levels 1, 3, 4 | Diff ≤ 0.5% pixels |
| Performance | Playwright + Chrome tracing | Reference project load time and orbit frame time | Fails PR on >10% regression |
| Manual | Device checklist | MacBook Safari, iPhone/iPad Safari, Android Chrome | Before each release |

## Resolved decisions

All open technical questions are settled; these rules apply on top of the sections above.

| Topic | Decision | Implementation |
| --- | --- | --- |
| Converter models | Benchmark before building | Task at the start of milestone M6: run 2–3 candidates on 5 real furniture photos on the 8 GB GPU, record time and quality, pick draft and HQ models |
| Reference object | User always taps its 4 corners | Corner points sent with the job (`referenceObject: { kind: 'a4' \| 'card', corners: Vec2[4] }`); converter solves scale from the known size, no auto-detection |
| History actions | Revert one change, or restore to that point | Revert applies the entry's `inverse` patches only if no later entry touches the same target and field, otherwise the button explains which later change blocks it. Restore applies all inverses back to that entry as one new, undoable entry |
| Phone / tablet | View, light edits, photo capture | Touch: orbit/walk, switch lights, variants and time; move, rotate, recolour objects; capture photos for textures and photo-to-3D. Wall drawing, part editing and calibration are desktop-only, hidden below 1024 px width |
| Units | Metric only (cm/m) | Typed input accepts `cm`, `m`, `mm` suffixes; default cm |
| PRD | Updated to match this spec | See [PRD.md](PRD.md) for product scope |

**Sources** (model notes in the converter section)

- [TripoSR requirements and limits](https://ai-tools-finder.pages.dev/tools/triposr)
- [InstantMesh overview](https://builderai-tools.pages.dev/tool/instantmesh)
- [TRELLIS.2 on 8 GB report](https://reddit.sentinel-team.org/posts/1su7mdv/snapshots/2026-04-24T21%3A23%3A19.131371Z)
