import {
  Box3,
  OrthographicCamera,
  RectAreaLight,
  SpotLight,
  Vector3,
  type Mesh,
  type MeshStandardMaterial,
} from 'three';
import type { PlanExportOptions } from '../export/planExport';
import type { HistoryEntry, LibraryItem, Material, Project } from '@rp/schema';
import { flushSave, isBootstrapDone, switchProject } from './bootstrap';
import { cursorKey } from '../persistence/autosave';
import { loadMaterials } from '../store/materialStore';
import type { ReferenceOptions } from '../test/referenceProject';
import { getDb } from '../persistence/db';
import { backupDates } from '../persistence/projects';
import { readDeviceSignals } from './deviceCheck';
import { pickStartQuality } from '../lights/deviceCheck';
import { feedFrames } from '../lights/qualityGuard';
import { shortcutsInstalled } from './shortcuts';
import { lampClientPoint } from '../viewport3d/MoveLamp3d';
import { objectClientPoint } from '../viewport3d/MoveObject3d';
import { objectGroups } from '../viewport3d/ObjectMesh';
import { partBatches, setBatching } from '../viewport3d/partBatches';
import { ghostMaterials, ghostObjects } from '../viewport3d/ghost';
import { aoState, lampLights, sceneProbe, skyLights } from '../viewport3d/lightRegistry';
import { glassGroupsInfo, materialGroupsInfo } from '../viewport3d/LevelGeometry';
import { setShadowStandIns } from '../viewport3d/shadowIndex';
import { markShadowsDirty } from '../viewport3d/shadowMapCache';
import { meshCache } from '../viewport3d/meshCache';
import { useSceneVersion } from '../viewport3d/geometryClient';
import { lastCapture, viewComposer } from '../viewport3d/captureRegistry';
import { screenToMm, mmToScreen, usePlanView } from '../plan2d/viewStore';
import { useWallTool } from '../plan2d/tools/wall';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { sunMoonDirection } from '@rp/geometry';

const nextFrame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

/**
 * Writes a project, its history, cursor, library items and materials into IndexedDB in one
 * transaction, then opens it through the real path (`switchProject`, so `openProject` in
 * load.ts is what is timed). `openMs` is the time `switchProject` takes; `sceneMs` runs on until
 * the geometry worker answered for the load and two frames passed, so the scene is drawn.
 */
async function openStored(data: {
  project: Project;
  entries?: HistoryEntry[];
  cursor?: number;
  library?: LibraryItem[];
  materials?: Material[];
}): Promise<{ ok: boolean; openMs: number; sceneMs: number; drawnMs: number; frames: number }> {
  const db = getDb();
  const { project, entries = [], library = [], materials = [] } = data;
  const cursor = data.cursor ?? entries.length;
  await db.transaction(
    'rw',
    [db.projects, db.history, db.meta, db.library, db.materials],
    async () => {
      await db.history
        .where('[projectId+seq]')
        .between([project.id, 0], [project.id, Infinity])
        .delete();
      await db.projects.put({
        id: project.id,
        name: project.name,
        updatedAt: new Date().toISOString(),
        doc: project,
      });
      await db.history.bulkPut(entries);
      await db.meta.put({ key: cursorKey(project.id), value: cursor });
      await db.library.bulkPut(library);
      await db.materials.bulkPut(materials);
    },
  );
  await loadMaterials();
  const startVersion = useSceneVersion.getState().version;
  const startFrame = sceneProbe.get?.().gl.info.render.frame ?? 0;
  const t0 = performance.now();
  const ok = await switchProject(project.id);
  const openMs = performance.now() - t0;
  // the load's level build: the version moves once the worker answered
  await new Promise<void>((done) => {
    if (useSceneVersion.getState().version !== startVersion) return done();
    const unsub = useSceneVersion.subscribe((st) => {
      if (st.version !== startVersion) {
        unsub();
        done();
      }
    });
  });
  const sceneMs = performance.now() - t0;
  await nextFrame();
  await nextFrame();
  const drawnMs = performance.now() - t0;
  const frames = (sceneProbe.get?.().gl.info.render.frame ?? 0) - startFrame;
  return { ok, openMs, sceneMs, drawnMs, frames };
}

type ProbeState = NonNullable<ReturnType<NonNullable<typeof sceneProbe.get>>>;

/**
 * Draws one frame the way the app does: through the effect composer when one is mounted (quality
 * 3 and up: the scene pass, ambient occlusion, the reflection prepass and passes at 4 and 5, the
 * composite and anti-aliasing), otherwise with the renderer alone. Counts every draw of the frame,
 * across all the composer's renders (three resets its counters on each `render` otherwise).
 */
function drawFrame({ gl, scene, camera }: ProbeState, composed = true) {
  const composer = composed ? viewComposer.current : null;
  const autoReset = gl.info.autoReset;
  gl.info.autoReset = false;
  gl.info.reset();
  try {
    if (composer) composer.render(0);
    else gl.render(scene, camera);
    return { calls: gl.info.render.calls, triangles: gl.info.render.triangles };
  } finally {
    gl.info.autoReset = autoReset;
  }
}

/**
 * What the app draws for the current view: `calls` and `triangles` for a frame that redraws
 * every shadow map (the frame after an edit), `orbitCalls` for a frame that only moves the camera
 * (the shadow maps are reused, see shadowMapCache.ts), both as the app draws them (through the
 * effect composer at quality 3 and up, `composed`); `sceneCalls` and `sceneOrbitCalls` are the
 * same frames drawn by the renderer alone, the scene's own share. Plus live geometries,
 * textures, programs, meshes and shadow casting lights.
 */
function renderStats() {
  const st = sceneProbe.get?.();
  if (!st) return null;
  const { gl, scene } = st;
  const wasDirty = gl.shadowMap.needsUpdate;
  gl.shadowMap.needsUpdate = true;
  const { calls, triangles } = drawFrame(st);
  // a camera-only frame as the app draws it now (with autoUpdate on, it redraws the maps too)
  const { calls: orbitCalls, triangles: orbitTriangles } = drawFrame(st);
  gl.shadowMap.needsUpdate = true;
  const sceneCalls = drawFrame(st, false).calls;
  const sceneOrbitCalls = drawFrame(st, false).calls;
  gl.shadowMap.needsUpdate = wasDirty;
  const meshes = { total: 0, instanced: 0, instances: 0, visible: 0 };
  let casters = 0;
  scene.traverse((o) => {
    const l = o as unknown as { isLight?: boolean; castShadow: boolean };
    if (l.isLight && l.castShadow && o.visible) casters++;
    if (!(o as Mesh).isMesh) return;
    meshes.total++;
    const im = o as unknown as { isInstancedMesh?: boolean; count: number };
    if (im.isInstancedMesh) {
      meshes.instanced++;
      meshes.instances += im.count;
    }
    if (o.visible) meshes.visible++;
  });
  const out = {
    calls,
    orbitCalls,
    orbitTriangles,
    sceneCalls,
    sceneOrbitCalls,
    composed: viewComposer.current !== null,
    casters,
    triangles,
    geometries: gl.info.memory.geometries,
    textures: gl.info.memory.textures,
    programs: gl.info.programs?.length ?? 0,
    meshes,
    shadowCache: !gl.shadowMap.autoUpdate,
  };
  st.invalidate();
  return out;
}

/**
 * Orbits the camera once around the orbit target in `frames` steps and draws each step
 * synchronously as the app does (through the effect composer at quality 3 and up; the canvas
 * renders on demand, so nothing else draws meanwhile); a one-pixel read after each frame waits
 * for the GPU. Returns the mean and 95th percentile frame time in ms and the draw calls of the
 * last frame. The camera is put back afterwards.
 */
function orbitFrames(frames = 60) {
  const st = sceneProbe.get?.();
  if (!st) return null;
  const { gl, camera } = st;
  const controls = st.controls as unknown as { target?: Vector3 } | null;
  const target = controls?.target?.clone() ?? new Vector3();
  const start = camera.position.clone();
  const offset = start.clone().sub(target);
  const radius = Math.hypot(offset.x, offset.z);
  const angle0 = Math.atan2(offset.z, offset.x);
  const ctx = gl.getContext();
  const px = new Uint8Array(4);
  const times: number[] = [];
  let calls = 0;
  for (let i = 0; i < frames; i++) {
    const a = angle0 + ((i + 1) / frames) * Math.PI * 2;
    camera.position.set(target.x + radius * Math.cos(a), start.y, target.z + radius * Math.sin(a));
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const t = performance.now();
    calls = drawFrame(st).calls;
    ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, px);
    times.push(performance.now() - t);
  }
  camera.position.copy(start);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  st.invalidate();
  const sorted = [...times].sort((a, b) => a - b);
  const mean = times.reduce((a, b) => a + b, 0) / Math.max(1, times.length);
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
  return { frames, mean, p95, calls };
}

/**
 * Only installed in builds made with `vite build --mode e2e` (pnpm build:e2e), which sets VITE_E2E to 1. Lets Playwright read timings, geometry
 * reports and rendered bounds that the DOM does not expose.
 */
export function installTestHooks(): void {
  if (import.meta.env.VITE_E2E !== '1') return;
  const planRect = () => document.querySelector('[data-testid="plan"]')!.getBoundingClientRect();
  const hooks = {
    getProject: () => useProjectStore.getState().project,
    getHistory: () => {
      const { cursor, lastSeq } = useProjectStore.getState().history;
      return { cursor, lastSeq };
    },
    /** The seq and action label of every kept entry, oldest first. */
    getHistoryLabels: () =>
      useProjectStore.getState().history.entries.map(({ seq, label }) => ({ seq, label })),
    getUi: () => useUiStore.getState(),
    /** Room-side length in mm of every wall that faces a room, from the derived state. */
    getInnerLengths: () => {
      const lengths: Record<string, number> = {};
      for (const room of Object.values(useProjectStore.getState().derived.rooms)) {
        for (const e of room.edges) {
          lengths[e.wallId] = Math.round(Math.hypot(e.to.x - e.from.x, e.to.y - e.from.y));
        }
      }
      return lengths;
    },
    get lastMeshUpdateMs() {
      return useSceneVersion.getState().lastMeshUpdateMs;
    },
    get sceneVersion() {
      return useSceneVersion.getState().version;
    },
    geometryReport: () => {
      const r = meshCache.report;
      return r
        ? {
            bulkheadCount: r.bulkheadCount,
            bulkheadLength: r.bulkheadLength,
            ceilingGaps: r.gapCount,
            ceilingOverlaps: r.overlapCount,
            gapArea: r.gapArea,
            overlapArea: r.overlapArea,
          }
        : null;
    },
    /**
     * What the scene holds for lighting: the sun and moon lights as rendered, their positions
     * for the current site and time, and every lamp's light.
     */
    lighting: () => {
      const { project } = useProjectStore.getState();
      const { previewDateTime } = useUiStore.getState();
      const sky = sunMoonDirection({
        ...project.site,
        dateTime: previewDateTime ?? project.site.dateTime,
      });
      const dir = (l: typeof skyLights.sun) =>
        l && { visible: l.visible, intensity: l.intensity, castShadow: l.castShadow };
      return {
        envLight: project.environment.envLight ?? false,
        // the ambient occlusion the last frame was drawn with, and the anti-aliasing after it
        ao: aoState.level,
        aoAntialias: aoState.antialias,
        // whether that frame had screen-space reflections, and at half resolution
        reflections: aoState.reflections,
        reflectionsHalfRes: aoState.reflectionsHalfRes,
        ambient: skyLights.hemi?.intensity ?? null,
        sun: dir(skyLights.sun),
        moon: dir(skyLights.moon),
        sunElevation: sky?.sun.elevation ?? null,
        sunAzimuth: sky?.sun.azimuth ?? null,
        moonElevation: sky?.moon.elevation ?? null,
        lamps: Object.fromEntries(
          [...lampLights].map(([id, l]) => [
            id,
            {
              type: l.type,
              visible: l.visible,
              intensity: l.intensity,
              castShadow: l.castShadow,
              color: [l.color.r, l.color.g, l.color.b],
              // world position of the light, and for a spot the world point it aims at (metres,
              // as the renderer last saw them)
              at: new Vector3().setFromMatrixPosition(l.matrixWorld).toArray(),
              width: l instanceof RectAreaLight ? l.width : null,
              aim:
                l instanceof SpotLight
                  ? new Vector3().setFromMatrixPosition(l.target.matrixWorld).toArray()
                  : null,
            },
          ]),
        ),
      };
    },
    /**
     * Renders the scene once from straight above (the ceilings are one-sided, so they do not hide
     * the floor) over the plan box and reads back what was drawn: the mean brightness 0..255 of a
     * small patch at each plan point (mm), and optionally the frame as a PNG data URL. The normal
     * view is redrawn afterwards.
     */
    topDownProbe: (
      box: { minX: number; minY: number; maxX: number; maxY: number },
      points: [number, number][],
      withImage = false,
    ) => {
      const st = sceneProbe.get?.();
      if (!st) return null;
      const { gl, scene } = st;
      const el = gl.domElement;
      const aspect = el.width / el.height;
      const cx = (box.minX + box.maxX) / 2000;
      const cz = (box.minY + box.maxY) / 2000;
      const halfH = Math.max((box.maxY - box.minY) / 2000, (box.maxX - box.minX) / 2000 / aspect);
      const cam = new OrthographicCamera(-halfH * aspect, halfH * aspect, halfH, -halfH, 0.1, 50);
      cam.position.set(cx, 20, cz);
      cam.up.set(0, 0, -1);
      cam.lookAt(cx, 0, cz);
      cam.updateMatrixWorld();
      gl.render(scene, cam);
      const ctx = gl.getContext();
      const buf = new Uint8Array(4 * 25);
      const lum = points.map(([x, z]) => {
        const px = Math.round(((x / 1000 - cx) / (halfH * aspect) + 1) * 0.5 * el.width);
        const py = Math.round(((z / 1000 - cz) / halfH + 1) * 0.5 * el.height);
        // z grows downwards in the image; GL rows count from the bottom
        ctx.readPixels(px - 2, el.height - py - 3, 5, 5, ctx.RGBA, ctx.UNSIGNED_BYTE, buf);
        let sum = 0;
        for (let i = 0; i < 25; i++)
          sum += 0.2126 * buf[i * 4]! + 0.7152 * buf[i * 4 + 1]! + 0.0722 * buf[i * 4 + 2]!;
        return sum / 25;
      });
      const image = withImage ? el.toDataURL('image/png') : null;
      st.invalidate();
      return { lum, image };
    },
    /**
     * Draws one frame of the normal 3D view (through the ambient occlusion composer when the
     * quality level has one) and reads back the mean brightness 0..255 of a small patch around
     * each world point (mm: plan x, height, plan y), and the RGB of the first point's patch centre.
     */
    viewProbe: (points: [number, number, number][]) => {
      const st = sceneProbe.get?.();
      if (!st) return null;
      st.advance(performance.now());
      const { gl, camera } = st;
      gl.setRenderTarget(null);
      const el = gl.domElement;
      const ctx = gl.getContext();
      const buf = new Uint8Array(4 * 25);
      const read = ([x, y, z]: [number, number, number]) => {
        const v = new Vector3(x / 1000, y / 1000, z / 1000).project(camera);
        const px = Math.round((v.x + 1) * 0.5 * el.width);
        const py = Math.round((v.y + 1) * 0.5 * el.height);
        ctx.readPixels(px - 2, py - 2, 5, 5, ctx.RGBA, ctx.UNSIGNED_BYTE, buf);
        let sum = 0;
        for (let i = 0; i < 25; i++)
          sum += 0.2126 * buf[i * 4]! + 0.7152 * buf[i * 4 + 1]! + 0.0722 * buf[i * 4 + 2]!;
        return { lum: sum / 25, rgb: [buf[48]!, buf[49]!, buf[50]!] };
      };
      const out = points.map(read);
      // the frame just drawn is the normal view, so it stays on the canvas without another one
      return { lum: out.map((o) => o.lum), rgb: out.map((o) => o.rgb) };
    },
    /**
     * The 3D camera: its mode, its position in mm (world axes: x and z are plan x and y, y is
     * height), the unit direction it looks along, its up vector, vertical field of view and aspect.
     */
    camera: () => {
      const st = sceneProbe.get?.();
      if (!st) return null;
      const c = st.camera;
      c.updateMatrixWorld();
      const d = c.getWorldDirection(new Vector3());
      return {
        mode: useUiStore.getState().cameraMode,
        position: { x: c.position.x * 1000, y: c.position.y * 1000, z: c.position.z * 1000 },
        direction: { x: d.x, y: d.y, z: d.z },
        up: { x: c.up.x, y: c.up.y, z: c.up.z },
        fov: 'fov' in c ? c.fov : null,
        aspect: 'aspect' in c ? c.aspect : null,
      };
    },
    /** The 3D material groups of walls, floors and ceilings: surface, material key, colour, texture and its repeat. */
    materialGroups: materialGroupsInfo,
    /** The window pane groups: opacity bucket, material opacity, depth write and shadow flags. */
    glassGroups: glassGroupsInfo,
    /** Colours and roughness of the rendered meshes of an object, one entry per part mesh. */
    objectColors: (id: string) => {
      const g = objectGroups.get(id);
      if (!g) return null;
      const out: { color: string; roughness: number; map: boolean }[] = [];
      g.traverse((o) => {
        const m = (o as Mesh).material as MeshStandardMaterial | undefined;
        if (m && 'roughness' in m)
          out.push({
            color: `#${m.color.getHexString()}`,
            roughness: m.roughness,
            map: m.map !== null,
          });
      });
      return out;
    },
    /**
     * Designs and compare mode as drawn: the compare choices and opacity (session state), the
     * objects and lamps the plan draws as themselves and as ghosts (with the ghost's SVG opacity),
     * the objects and lamps in the 3D scene, and every 3D ghost object with its materials'
     * opacity, transparency, depth write and whether any mesh casts a shadow.
     */
    variantView: () => {
      const ui = useUiStore.getState();
      const plan = document.querySelector('[data-testid="plan"]');
      const ids = (sel: string) =>
        [...(plan?.querySelectorAll(sel) ?? [])].map((el) => el.getAttribute('data-id') ?? '');
      const planGhosts = [...(plan?.querySelectorAll('[data-ghost]') ?? [])].map((el) => ({
        kind: el.getAttribute('data-ghost'),
        id: (el.getAttribute('data-testid') ?? '').replace(/^ghost-(object|light)-/, ''),
        opacity: Number(el.getAttribute('opacity')),
      }));
      const sceneGhosts = [...ghostObjects].map(([id, g]) => {
        const mats: { opacity: number; transparent: boolean; depthWrite: boolean }[] = [];
        let casts = false;
        g.traverse((o) => {
          const m = (o as Mesh).material as MeshStandardMaterial | undefined;
          if ((o as Mesh).isMesh && o.castShadow) casts = true;
          if (m && 'opacity' in m)
            mats.push({ opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite });
        });
        return { id, materials: mats, castShadow: casts };
      });
      return {
        compare: { ...ui.compare },
        opacity: ui.compareOpacity,
        planObjects: ids('[data-kind="object"]'),
        planLights: ids('[data-kind="light"]'),
        planGhosts,
        sceneObjects: [...objectGroups.keys()],
        sceneLamps: [...lampLights.keys()],
        sceneGhosts,
        ghostMaterialOpacities: [...new Set([...ghostMaterials].map((m) => m.opacity))],
      };
    },
    /** World bounding box of a rendered object, in mm. */
    objectBox: (id: string) => {
      const g = objectGroups.get(id);
      if (!g) return null;
      g.updateWorldMatrix(true, true);
      const b = new Box3().setFromObject(g);
      return {
        min: { x: b.min.x * 1000, y: b.min.y * 1000, z: b.min.z * 1000 },
        max: { x: b.max.x * 1000, y: b.max.y * 1000, z: b.max.z * 1000 },
      };
    },
    /** Client coordinates of the centre of a rendered object in the 3D pane. */
    objectClientPoint,
    /** Client coordinates of the centre of a rendered lamp in the 3D pane. */
    lampClientPoint,
    /** Client coordinates -> plan mm. */
    toMm: (clientX: number, clientY: number) => {
      const r = planRect();
      return screenToMm(usePlanView.getState(), clientX - r.left, clientY - r.top);
    },
    /** Plan mm -> client coordinates. */
    toScreen: (x: number, y: number) => {
      const r = planRect();
      const p = mmToScreen(usePlanView.getState(), { x, y });
      return { x: r.left + p.x, y: r.top + p.y };
    },
    /** Plan mm -> client coordinates as currently drawn, read from the DOM rather than the view state. */
    toScreenDrawn: (x: number, y: number) => {
      const svg = document.querySelector<SVGSVGElement>('[data-testid="plan"]')!;
      const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()!);
      return { x: p.x, y: p.y };
    },
    setPlanScale: (scale: number) => usePlanView.getState().setScale(scale, { x: 0, y: 0 }),
    setPlanOrigin: (x: number, y: number) => usePlanView.setState({ originX: x, originY: y }),
    /** The wall tool's last snap result, or null while the tool is idle. */
    getWallSnap: () => useWallTool.getState().snap,
    measureText: () =>
      document.querySelector('[data-testid="measure-readout"]')?.textContent ?? null,
    /**
     * Feeds the quality frame guard `count` frames `ms` apart on a fake clock. Real frames never
     * reach the guard in this build, so the suite keeps the level it sets.
     */
    feedFrames,
    /** The device check's signals as this browser reports them, and the level they give. */
    deviceCheck: () => {
      const signals = readDeviceSignals();
      return { signals, level: pickStartQuality(signals) };
    },
    /**
     * The last 3D view screenshot: its size and whether it was drawn through the effect composer
     * (quality 3 and up); null before the first one.
     */
    lastViewCapture: () => (lastCapture.current ? { ...lastCapture.current } : null),
    /**
     * The plan export's SVG for the current project, with the dialog's defaults (PNG, A4, 1:50,
     * 150 dpi, the current Lengths setting) unless overridden; null when there is nothing to draw.
     */
    planExportSvg: async (options: Partial<PlanExportOptions> = {}): Promise<string | null> => {
      const { preparePlanExport } = await import('../export/planExport');
      const { project, derived } = useProjectStore.getState();
      const prepared = preparePlanExport(
        project,
        derived,
        {
          format: 'png',
          paper: 'A4',
          scale: 50,
          dpi: 150,
          ceilings: false,
          lamps: false,
          lengthMode: useUiStore.getState().lengthMode,
          ...options,
        },
        new Date(),
      );
      return prepared?.svg ?? null;
    },
    /** True once the app has mounted and keyboard shortcuts are listening. */
    ready: () => isBootstrapDone() && shortcutsInstalled(),
    /** True once the project has loaded; unlike `ready` it does not need the shortcuts (the phone shell has none). */
    bootstrapped: () => isBootstrapDone(),
    flushSave,
    /**
     * Writes the backup reminder's dates into `meta` (null deletes one) and has the reminder read
     * them again, so a spec can make a backup look old without waiting a week.
     */
    setBackupDates: async (dates: {
      lastExportAt?: string | null;
      firstSaveAt?: string | null;
    }) => {
      const db = getDb();
      const entries = Object.entries(dates);
      await db.transaction('rw', db.meta, async () => {
        await db.meta.bulkDelete(entries.filter(([, v]) => v === null).map(([key]) => key));
        await db.meta.bulkPut(
          entries.filter(([, v]) => typeof v === 'string').map(([key, value]) => ({ key, value })),
        );
      });
      useUiStore.getState().bumpBackupCheck();
    },
    /**
     * Generates the reference project (10 rooms, 300 objects, 5000 history entries unless
     * `options` say otherwise) and opens it through IndexedDB and `switchProject`; see `openStored`.
     */
    loadReferenceProject: async (options: ReferenceOptions = {}) => {
      const { referenceProject } = await import('../test/referenceProject');
      const ref = referenceProject(options);
      const timing = await openStored(ref);
      return { ...timing, projectId: ref.project.id };
    },
    /** Stores any project (with its history and cursor) and opens it the same way. */
    loadProject: (project: Project, entries: HistoryEntry[] = [], cursor?: number) =>
      openStored({ project, entries, ...(cursor !== undefined ? { cursor } : {}) }),
    renderStats,
    orbitFrames,
    /**
     * Turns the performance pass's two renderer changes off or on, to measure what each saves:
     * instanced part batches (applies to objects mounted afterwards, so open a project next),
     * cached shadow maps and the shadow stand-ins of heavy imported meshes (at once).
     */
    perfSwitches: (s: { batching?: boolean; shadowCache?: boolean; shadowStandIns?: boolean }) => {
      if (s.batching !== undefined) setBatching(s.batching);
      const gl = sceneProbe.get?.().gl;
      if (gl && s.shadowCache !== undefined) gl.shadowMap.autoUpdate = !s.shadowCache;
      if (s.shadowStandIns !== undefined) {
        setShadowStandIns(s.shadowStandIns);
        markShadowsDirty();
      }
    },
    /** The part batches: how many, how many parts they draw, and the parts per batch. */
    partBatches: () => partBatches.stats(),
    /** The backup reminder's dates as stored. */
    backupDates: () => backupDates(getDb()),
  };
  (window as unknown as { __RP_TEST__: typeof hooks }).__RP_TEST__ = hooks;
}
