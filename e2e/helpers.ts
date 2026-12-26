import { expect, type Page } from '@playwright/test';

interface RpHooks {
  getProject: () => {
    rooms: Record<
      string,
      {
        id: string;
        name: string;
        wallIds: string[];
        variantIds: string[];
        activeVariantId: string;
      }
    >;
    walls: Record<
      string,
      {
        id: string;
        startNodeId: string;
        endNodeId: string;
        thickness: number;
        faces: Record<
          'left' | 'right',
          {
            skirting?: { height: number; depth: number };
            crown?: { height: number; depth: number };
          }
        >;
      }
    >;
    nodes: Record<string, { id: string; pos: { x: number; y: number } }>;
    objects: Record<
      string,
      {
        id: string;
        name: string;
        position: { x: number; y: number; z: number };
        rotation: { x: number; y: number; z: number };
        partIds: string[];
        libraryItemId?: string;
        linkMode?: string;
        mirrorX?: boolean;
        childObjectIds?: string[];
        groupId?: string;
        roomId?: string;
        variantId?: string;
      }
    >;
    parts: Record<
      string,
      {
        id: string;
        name: string;
        objectId: string;
        shape: { kind: string; size?: { x: number; y: number; z: number }; radius?: number };
        position: { x: number; y: number; z: number };
        materialId?: string;
      }
    >;
    ceilings: Record<
      string,
      {
        id: string;
        polygon: { x: number; y: number }[];
        shape: { kind: string; height: number };
        materialId?: string;
      }
    >;
    variants: Record<
      string,
      {
        id: string;
        roomId: string;
        name: string;
        floorMaterialId?: string;
        faceMaterials: Record<string, string>;
      }
    >;
    openings: Record<string, { id: string; wallId: string; kind: string; opacity?: number }>;
    lights: Record<
      string,
      {
        id: string;
        kind: string;
        on: boolean;
        preset: string;
        kelvin: number;
        lumens: number;
        tilt?: number;
        length?: number;
        yaw?: number;
        beamAngle?: number;
        position: { x: number; y: number; z: number };
      }
    >;
    site: { lat: number; lng: number; northDeg: number; dateTime: string };
    environment: { mood: string; envLight?: boolean };
    id: string;
  };
  lighting: () => {
    envLight: boolean;
    ao: 'none' | 'low' | 'high';
    aoAntialias: 'fxaa' | 'smaa' | null;
    reflections: 'none' | 'ssr';
    reflectionsHalfRes: boolean | null;
    ambient: number | null;
    sun: { visible: boolean; intensity: number; castShadow: boolean } | null;
    moon: { visible: boolean; intensity: number; castShadow: boolean } | null;
    sunElevation: number | null;
    sunAzimuth: number | null;
    moonElevation: number | null;
    lamps: Record<
      string,
      {
        type: string;
        visible: boolean;
        intensity: number;
        castShadow: boolean;
        color: number[];
        at: number[];
        aim: number[] | null;
        width: number | null;
      }
    >;
  };
  topDownProbe: (
    box: { minX: number; minY: number; maxX: number; maxY: number },
    points: [number, number][],
    withImage?: boolean,
  ) => { lum: number[]; image: string | null } | null;
  viewProbe: (
    points: [number, number, number][],
  ) => { lum: number[]; rgb: [number, number, number][] } | null;
  getUi: () => {
    select: (kind: string, ids: string[]) => void;
    armedObject: string | null;
    armedLight: string | null;
    selection: { kind: string; ids: string[] };
    lengthMode: 'inner' | 'centre';
    tool: string;
    quality: number;
    qualityCap: number | null;
    guardOff: boolean;
  };
  feedFrames: (ms: number, count: number) => void;
  deviceCheck: () => {
    signals: {
      renderer: string | null;
      coarsePointer: boolean;
      screenShort: number | null;
      cores: number | null;
    };
    level: number;
  };
  getInnerLengths: () => Record<string, number>;
  camera: () => {
    mode: 'orbit' | 'top' | 'walk';
    position: { x: number; y: number; z: number };
    direction: { x: number; y: number; z: number };
    up: { x: number; y: number; z: number };
    fov: number | null;
    aspect: number | null;
  } | null;
  objectClientPoint: (id: string) => { x: number; y: number } | null;
  lampClientPoint: (id: string) => { x: number; y: number } | null;
  getHistory: () => { cursor: number; lastSeq: number };
  getHistoryLabels: () => { seq: number; label: string }[];
  lastMeshUpdateMs: number;
  sceneVersion: number;
  geometryReport: () => {
    bulkheadCount: number;
    bulkheadLength: number;
    ceilingGaps: number;
    ceilingOverlaps: number;
  } | null;
  materialGroups: () => {
    surface: 'wall' | 'floor' | 'ceiling';
    key: string;
    color: string;
    roughness: number;
    map: boolean;
    normalMap: boolean;
    repeat: { x: number; y: number } | null;
    uvSpan: { u: number; v: number };
  }[];
  glassGroups: () => {
    bucket: number;
    opacity: number;
    depthWrite: boolean;
    castShadow: boolean;
    lightBlock: number;
    receiveShadow: boolean;
  }[];
  variantView: () => {
    compare: Record<string, string>;
    opacity: number;
    planObjects: string[];
    planLights: string[];
    planGhosts: { kind: string; id: string; opacity: number }[];
    sceneObjects: string[];
    sceneLamps: string[];
    sceneGhosts: {
      id: string;
      materials: { opacity: number; transparent: boolean; depthWrite: boolean }[];
      castShadow: boolean;
    }[];
    ghostMaterialOpacities: number[];
  };
  objectColors: (id: string) => { color: string; roughness: number; map: boolean }[] | null;
  objectBox: (id: string) => {
    min: { x: number; y: number; z: number };
    max: { x: number; y: number; z: number };
  } | null;
  toMm: (x: number, y: number) => { x: number; y: number };
  toScreen: (x: number, y: number) => { x: number; y: number };
  toScreenDrawn: (x: number, y: number) => { x: number; y: number };
  setPlanScale: (s: number) => void;
  setPlanOrigin: (x: number, y: number) => void;
  getWallSnap: () => { kind: string; point: { x: number; y: number }; targetId?: string } | null;
  flushSave: () => Promise<void>;
  setBackupDates: (dates: {
    lastExportAt?: string | null;
    firstSaveAt?: string | null;
  }) => Promise<void>;
  backupDates: () => Promise<{ lastExportAt: string | null; firstSaveAt: string | null }>;
  planExportSvg: (options?: Record<string, unknown>) => Promise<string | null>;
  lastViewCapture: () => { width: number; height: number; composed: boolean } | null;
  ready: () => boolean;
  bootstrapped: () => boolean;
  loadReferenceProject: (options?: {
    rooms?: number;
    cols?: number;
    objects?: number;
    history?: number;
    seed?: number;
  }) => Promise<OpenTiming & { projectId: string }>;
  loadProject: (project: unknown, entries?: unknown[], cursor?: number) => Promise<OpenTiming>;
  renderStats: () => RenderStats | null;
  perfSwitches: (s: {
    batching?: boolean;
    shadowCache?: boolean;
    shadowStandIns?: boolean;
  }) => void;
  partBatches: () => { batches: number; parts: number; sizes: Record<string, number> };
  orbitFrames: (
    frames?: number,
  ) => { frames: number; mean: number; p95: number; calls: number } | null;
}

/** `loadReferenceProject` and `loadProject`: how long the real open path took, in ms. */
export interface OpenTiming {
  ok: boolean;
  /** `switchProject`: read, validate and load into the store. */
  openMs: number;
  /** Until the geometry worker answered for the load. */
  sceneMs: number;
  /** Until two frames after that. */
  drawnMs: number;
  /** Frames the renderer drew meanwhile. */
  frames: number;
}

/** The 3D view as the renderer reports it (see `renderStats` in testHooks.ts). */
export interface RenderStats {
  /** Draws of a frame that redraws every shadow map: the frame after an edit. */
  calls: number;
  /** Draws of a frame that only moves the camera: an orbit frame. */
  orbitCalls: number;
  orbitTriangles: number;
  /** The same two frames drawn by the renderer alone, without the effect composer. */
  sceneCalls: number;
  sceneOrbitCalls: number;
  /** The frames went through the effect composer (quality 3 and up). */
  composed: boolean;
  /** Lights that cast a shadow. */
  casters: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  meshes: { total: number; instanced: number; instances: number; visible: number };
  /** Shadow maps are redrawn only when the scene changes. */
  shadowCache: boolean;
}

declare global {
  interface Window {
    __RP_TEST__: RpHooks;
  }
}

async function waitReady(page: Page): Promise<void> {
  await expect(page.getByTestId('plan')).toBeVisible();
  await expect(page.getByTestId('save-status')).toHaveText('Saved');
  // the lazy 3D panel changes the layout when it mounts; wait so screen mappings stay valid
  await expect(page.getByTestId('viewport3d').locator('canvas')).toBeVisible();
  const hasReady = await page.evaluate(() => typeof window.__RP_TEST__?.ready === 'function');
  if (!hasReady) {
    throw new Error(
      'The test hooks have no ready(), so the preview is serving a stale build. Run `pnpm build:e2e` and stop any preview already running on port 4173.',
    );
  }
  // the hooks exist before bootstrap finishes; ready() is true once bootstrap is done and shortcuts are listening
  await page.waitForFunction(() => !!window.__RP_TEST__ && window.__RP_TEST__.ready());
}

export async function openApp(page: Page): Promise<void> {
  await page.goto('/');
  await waitReady(page);
}

/** Reload and wait until the app is usable again. Use this, not page.reload(), before sending keys. */
export async function reloadApp(page: Page): Promise<void> {
  await page.reload();
  await waitReady(page);
}

export const project = (page: Page) => page.evaluate(() => window.__RP_TEST__.getProject());

/**
 * Client coordinates of a plan point. The view state can run a frame ahead of what is drawn
 * (for example while the 3D panel is mounting), so wait until both agree before using it.
 */
export async function screenOf(
  page: Page,
  x: number,
  y: number,
): Promise<{ x: number; y: number }> {
  const read = () =>
    page.evaluate(
      ([px, py]) => ({
        state: window.__RP_TEST__.toScreen(px, py),
        drawn: window.__RP_TEST__.toScreenDrawn(px, py),
      }),
      [x, y] as const,
    );
  await expect
    .poll(async () => {
      const { state, drawn } = await read();
      return Math.hypot(state.x - drawn.x, state.y - drawn.y) < 0.5;
    })
    .toBe(true);
  return (await read()).state;
}

export async function clickAt(
  page: Page,
  x: number,
  y: number,
  options: { modifiers?: ('Control' | 'Shift' | 'Alt')[]; clickCount?: number } = {},
): Promise<void> {
  const p = await screenOf(page, x, y);
  await page.mouse.click(p.x, p.y, options);
}

export async function moveTo(page: Page, x: number, y: number): Promise<void> {
  const p = await screenOf(page, x, y);
  await page.mouse.move(p.x, p.y);
}

export async function dragMm(
  page: Page,
  from: [number, number],
  to: [number, number],
  steps = 8,
): Promise<void> {
  const a = await screenOf(page, ...from);
  const b = await screenOf(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps });
  await page.mouse.up();
}

export const tool = (page: Page, name: string) => page.getByTestId(`tool-${name}`).click();

/**
 * Draws a closed chain with the wall tool by typing each inner-face length (cm), the way a
 * person would: click the start, point in a direction, type the length, Enter.
 */
export async function drawChain(
  page: Page,
  start: [number, number],
  steps: { dir: 'right' | 'down' | 'left' | 'up'; cm: number }[],
): Promise<void> {
  await tool(page, 'wall');
  await clickAt(page, ...start);
  let [x, y] = start;
  const input = page.getByTestId('wall-length-input');
  for (const s of steps) {
    const dx = s.dir === 'right' ? 600 : s.dir === 'left' ? -600 : 0;
    const dy = s.dir === 'down' ? 600 : s.dir === 'up' ? -600 : 0;
    await moveTo(page, x + dx, y + dy);
    await input.fill(String(s.cm));
    await input.press('Enter');
    const len = s.cm * 10 + 100;
    x += s.dir === 'right' ? len : s.dir === 'left' ? -len : 0;
    y += s.dir === 'down' ? len : s.dir === 'up' ? -len : 0;
  }
}

/** The standard test room: 400 x 350 cm inside, centre line starting at (1000, 1000). */
export async function drawStandardRoom(
  page: Page,
  start: [number, number] = [1000, 1000],
): Promise<void> {
  await drawChain(page, start, [
    { dir: 'right', cm: 400 },
    { dir: 'down', cm: 350 },
    { dir: 'left', cm: 400 },
    { dir: 'up', cm: 350 },
  ]);
  await expect.poll(async () => Object.keys((await project(page)).rooms).length).toBe(1);
}

export const waitSaved = (page: Page) =>
  expect(page.getByTestId('save-status')).toHaveText('Saved');

/** Opens the toolbar's Lighting menu (it opens on hover) and returns once its panel shows. */
export async function openLighting(page: Page) {
  await page.getByTestId('lighting-menu').hover();
  await expect(page.getByTestId('lighting-panel')).toBeVisible();
}

/**
 * Turns the Environment light on or off through its checkbox in the toolbar's Lighting menu (the
 * menu is closed again afterwards) and waits for the project to hold it. Off is the default; on
 * switches the sun, moon and sky light (and the time, date and mood controls) on and removes the
 * fixed ambient.
 */
export async function setEnvLight(page: Page, on: boolean): Promise<void> {
  await openLighting(page);
  const box = page.getByTestId('env-light');
  if (on) await box.check();
  else await box.uncheck();
  await expect.poll(async () => (await project(page)).environment.envLight ?? false).toBe(on);
  await closeLighting(page);
}

/** Asserts the Environment light checkbox state, reading it from the Lighting menu. */
export async function expectEnvLight(page: Page, on: boolean): Promise<void> {
  await openLighting(page);
  const box = page.getByTestId('env-light');
  if (on) await expect(box).toBeChecked();
  else await expect(box).not.toBeChecked();
  await closeLighting(page);
}

/** Closes the Lighting menu with Escape, which also leaves the page free of its panel. */
async function closeLighting(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.mouse.move(800, 600);
  await expect(page.getByTestId('lighting-panel')).toBeHidden();
}

/** Adds a lamp of this kind from the Lighting menu; the menu closes itself afterwards. */
export async function clickAddLamp(page: Page, kind: string) {
  await openLighting(page);
  await page.getByTestId(`add-lamp-${kind}`).click();
  await expect(page.getByTestId('lighting-panel')).toBeHidden();
}

/** Opens a toolbar hover menu by its button test id and waits for its panel. */
async function openMenu(page: Page, button: string, panel: string) {
  await page.getByTestId(button).hover();
  await expect(page.getByTestId(panel)).toBeVisible();
}

/** Picks a door or window kind from the toolbar's Door or Window menu; this starts the tool. */
export async function pickOpening(page: Page, kind: string) {
  const family = kind.endsWith('Door') ? 'door' : 'window';
  await openMenu(page, `${family}-menu`, `${family}-panel`);
  await page.getByTestId(`opening-kind-${kind}`).click();
  await expect(page.getByTestId(`${family}-panel`)).toBeHidden();
}

/** Opens the toolbar's Export menu and picks Export plan or Export view. */
export async function openExport(page: Page, kind: 'plan' | 'view') {
  await openMenu(page, 'export-menu', 'export-menu-panel');
  await page.getByTestId(`export-${kind}`).click();
  await expect(page.getByTestId('export-dialog')).toBeVisible();
}

/** Picks an item of the toolbar's Object menu: a preset id (`box`, `cabinet`, ...), `library` or `glb`. */
export async function pickObject(page: Page, name: string) {
  await openMenu(page, 'object-menu', 'object-menu-panel');
  const id = name === 'library' ? 'open-library' : name === 'glb' ? 'import-glb' : `add-${name}`;
  await page.getByTestId(id).click();
  await expect(page.getByTestId('object-menu-panel')).toBeHidden();
}

/** Mean of the per-pixel largest channel difference, and the share of pixels off by more than 24. */
export async function imageDiff(page: Page, a: string, b: string) {
  return page.evaluate(
    async ([x, y]) => {
      const load = async (src: string) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, c.width, c.height).data;
      };
      const [p, q] = await Promise.all([load(x), load(y)]);
      let off = 0;
      let sum = 0;
      for (let i = 0; i < p.length; i += 4) {
        const d = Math.max(
          Math.abs(p[i]! - q[i]!),
          Math.abs(p[i + 1]! - q[i + 1]!),
          Math.abs(p[i + 2]! - q[i + 2]!),
        );
        sum += d;
        if (d > 24) off++;
      }
      const n = p.length / 4;
      return { mean: sum / n, off: off / n };
    },
    [a, b] as const,
  );
}
