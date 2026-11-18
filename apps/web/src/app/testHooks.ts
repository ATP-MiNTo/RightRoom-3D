import { Box3, type Mesh, type MeshStandardMaterial } from 'three';
import { flushSave, isBootstrapDone } from './bootstrap';
import { shortcutsInstalled } from './shortcuts';
import { objectClientPoint } from '../viewport3d/MoveObject3d';
import { objectGroups } from '../viewport3d/ObjectMesh';
import { lampLights, skyLights } from '../viewport3d/lightRegistry';
import { materialGroupsInfo } from '../viewport3d/LevelGeometry';
import { meshCache } from '../viewport3d/meshCache';
import { useSceneVersion } from '../viewport3d/geometryClient';
import { screenToMm, mmToScreen, usePlanView } from '../plan2d/viewStore';
import { useWallTool } from '../plan2d/tools/wall';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { sunMoonDirection } from '@rp/geometry';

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
     * What the scene holds for lighting: the sky lights as rendered, the sun and moon positions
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
            },
          ]),
        ),
      };
    },
    /** The 3D material groups of walls, floors and ceilings: surface, material key, colour, texture and its repeat. */
    materialGroups: materialGroupsInfo,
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
    /** True once the app has mounted and keyboard shortcuts are listening. */
    ready: () => isBootstrapDone() && shortcutsInstalled(),
    flushSave,
  };
  (window as unknown as { __RP_TEST__: typeof hooks }).__RP_TEST__ = hooks;
}
