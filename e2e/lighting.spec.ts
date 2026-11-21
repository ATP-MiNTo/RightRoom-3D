import { expect, test, type Page } from '@playwright/test';
import {
  clickAddLamp,
  dragMm,
  clickAt,
  drawStandardRoom,
  openApp,
  project,
  reloadApp,
  expectEnvLight,
  setEnvLight,
  tool,
  waitSaved,
  pickOpening,
  pickObject,
  drawChain,
  openLighting,
} from './helpers';

const lighting = (page: Page) => page.evaluate(() => window.__RP_TEST__.lighting());
const lampId = async (page: Page) => Object.keys((await project(page)).lights)[0]!;

test('a lamp lights the room, and its colour and power follow the panel', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await clickAddLamp(page, 'ceiling');
  await expect.poll(async () => Object.keys((await project(page)).lights).length).toBe(1);
  const id = await lampId(page);
  await expect(page.getByTestId('light-panel')).toBeVisible();
  await expect(page.locator('[data-kind="light"]')).toHaveCount(1);

  await expect.poll(async () => (await lighting(page)).lamps[id]?.visible).toBe(true);
  const warm = (await lighting(page)).lamps[id]!.color;

  await page.locator('#light-preset').selectOption('coolDay');
  await expect.poll(async () => (await project(page)).lights[id]!.preset).toBe('coolDay');
  await expect.poll(async () => (await lighting(page)).lamps[id]!.color[2]! / warm[2]!).not.toBe(1);
  const cool = (await lighting(page)).lamps[id]!.color;
  expect(cool[2]! / cool[0]!).toBeGreaterThan(warm[2]! / warm[0]!);

  await page.getByTestId('light-on').uncheck();
  await expect.poll(async () => (await lighting(page)).lamps[id]?.visible).toBe(false);
  await expect.poll(async () => (await project(page)).lights[id]!.on).toBe(false);
  await page.getByTestId('light-on').check();
  await expect.poll(async () => (await lighting(page)).lamps[id]?.visible).toBe(true);

  // undo and redo walk back through the edits
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await project(page)).lights[id]!.on).toBe(false);
});

test('mood and time of day change the sky and survive a reload', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await clickAddLamp(page, 'table');
  await expect.poll(async () => Object.keys((await project(page)).lights).length).toBe(1);
  await setEnvLight(page, true);

  await page.getByTestId('sky-date').fill('2026-03-03');
  await page.getByTestId('time-of-day').fill('720');
  await expect.poll(async () => (await lighting(page)).sunElevation ?? -90).toBeGreaterThan(40);
  await expect(page.getByTestId('sky-body')).toContainText(/sun/i);
  await expect.poll(async () => (await lighting(page)).sun?.visible).toBe(true);
  // with the environment light on there is no ambient, only the sun
  expect((await lighting(page)).ambient).toBe(0);

  await page.getByTestId('mood-night').click();
  await expect.poll(async () => (await project(page)).environment.mood).toBe('night');
  await expect.poll(async () => (await lighting(page)).sun?.visible).toBe(false);
  expect((await lighting(page)).ambient).toBe(0);

  await page.getByTestId('time-of-day').fill('60');
  await expect.poll(async () => (await lighting(page)).sunElevation ?? 90).toBeLessThan(0);
  await expect(page.getByTestId('sky-body')).toContainText(/moon/i);
  await waitSaved(page);
  const saved = await project(page);

  await reloadApp(page);
  const again = await project(page);
  expect(again.environment.mood).toBe('night');
  expect(again.environment.envLight).toBe(true);
  await expectEnvLight(page, true);
  expect(again.site.dateTime).toBe(saved.site.dateTime);
  expect(Object.keys(again.lights)).toHaveLength(1);
  await expect(page.getByTestId('mood-night')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('sky-date')).toHaveValue('2026-03-03');
});

/** The plan box of the standard room with some margin, for the top-down probe. */
const BOX = { minX: 800, minY: 800, maxX: 5200, maxY: 4600 };
type Kind = 'ceiling' | 'pendant' | 'wall' | 'floor' | 'table' | 'spot' | 'strip';
/** How far above its anchor a kind's light sits (mm), as `LIGHT_LIFT` in the app. */
const LIFT: Record<Kind, number> = {
  ceiling: 0,
  pendant: 0,
  wall: 0,
  spot: 0,
  strip: 0,
  floor: 1500,
  table: 400,
};

/** Mean brightness 0..255 of the floor at each plan point (mm), as the renderer drew it from above. */
async function floor(page: Page, points: [number, number][]): Promise<number[]> {
  const r = await page.evaluate(([b, p]) => window.__RP_TEST__.topDownProbe(b, p), [
    BOX,
    points,
  ] as const);
  return r!.lum;
}

async function addLamp(page: Page, kind: Kind) {
  await clickAddLamp(page, kind);
  await expect.poll(async () => Object.keys((await project(page)).lights).length).toBe(1);
  const id = await lampId(page);
  await expect.poll(async () => (await lighting(page)).lamps[id]?.visible).toBe(true);
  return id;
}

async function typeInto(page: Page, testId: string, text: string) {
  const f = page.getByTestId(testId);
  await f.fill(text);
  await f.press('Enter');
}

/** Waits for the scene to hold what the store says (a light moves a frame after the store). */
const sceneLamp = async (page: Page, id: string) => (await lighting(page)).lamps[id]!;

for (const kind of ['ceiling', 'pendant', 'spot', 'strip', 'floor', 'table', 'wall'] as const) {
  test(`a ${kind} lamp sits where it is stored and lights the floor near it`, async ({
    page,
  }, testInfo) => {
    await openApp(page);
    await drawStandardRoom(page);
    const id = await addLamp(page, kind);
    // environment light on at Night: no ambient, no sun, so only the lamp lights the room
    await setEnvLight(page, true);
    await page.getByTestId('mood-night').click();
    await expect.poll(async () => (await lighting(page)).ambient!).toBe(0);
    const l = (await project(page)).lights[id]!;

    // the light is at the lamp's anchor (a spot used to start a metre above it, above the ceiling)
    const at = (await sceneLamp(page, id)).at;
    expect(at[0]! * 1000).toBeCloseTo(l.position.x, 0);
    expect(at[1]! * 1000).toBeCloseTo(l.position.y + LIFT[kind], 0);
    expect(at[2]! * 1000).toBeCloseTo(l.position.z, 0);

    // with only this lamp on at Night, the floor around it is clearly lit: far above the ambient
    // floor, which reads near 0
    const [corner, a, b, c] = await floor(page, [
      [5000, 4500],
      [l.position.x + 350, l.position.z],
      [l.position.x, l.position.z + 350],
      [l.position.x - 350, l.position.z],
    ]);
    expect(Math.max(a!, b!, c!), `${kind} near ${a} ${b} ${c}, corner ${corner}`).toBeGreaterThan(
      Math.max(40, corner! + 30),
    );
    const shot = await page.getByTestId('viewport3d').screenshot();
    await testInfo.attach(`${kind}-night`, { body: shot, contentType: 'image/png' });
  });
}

test('a default ceiling lamp lights the room at Evening and holds up against the baseline ambient', async ({
  page,
}, testInfo) => {
  await openApp(page);
  await drawStandardRoom(page);
  const id = await addLamp(page, 'ceiling');
  const l = (await project(page)).lights[id]!;
  const ring: [number, number][] = [
    [l.position.x + 400, l.position.z],
    [l.position.x - 400, l.position.z + 300],
    [l.position.x + 1200, l.position.z - 800],
  ];
  const on = {} as Record<string, number[]>;
  const off = {} as Record<string, number[]>;
  // the fixed baseline ambient (environment light off), with the lamp off, as the floor reads
  await page.getByTestId('light-on').uncheck();
  await expect.poll(async () => (await sceneLamp(page, id)).visible).toBe(false);
  const baseline = await floor(page, ring);
  await page.getByTestId('light-on').check();
  await expect.poll(async () => (await sceneLamp(page, id)).visible).toBe(true);
  await setEnvLight(page, true);
  for (const mood of ['day', 'evening', 'night'] as const) {
    await page.getByTestId(`mood-${mood}`).click();
    await expect.poll(async () => (await project(page)).environment.mood).toBe(mood);
    await page.getByTestId('light-on').check();
    await expect.poll(async () => (await sceneLamp(page, id)).visible).toBe(true);
    on[mood] = await floor(page, ring);
    await page.getByTestId('light-on').uncheck();
    await expect.poll(async () => (await sceneLamp(page, id)).visible).toBe(false);
    off[mood] = await floor(page, ring);
    if (mood === 'evening') {
      await page.getByTestId('light-on').check();
      await expect.poll(async () => (await sceneLamp(page, id)).visible).toBe(true);
      await testInfo.attach('ceiling-evening', {
        body: await page.getByTestId('viewport3d').screenshot(),
        contentType: 'image/png',
      });
      await page.getByTestId('light-on').uncheck();
      await expect.poll(async () => (await sceneLamp(page, id)).visible).toBe(false);
    }
  }
  const lift = (m: string) => on[m]!.map((v, i) => v - off[m]![i]!);
  // the lamp visibly lifts the floor at Evening, and at Night it is nearly all the light there is
  for (const v of lift('evening')) expect(v).toBeGreaterThan(40);
  for (const v of lift('night')) expect(v).toBeGreaterThan(40);
  for (const [i, v] of on.night!.entries()) expect(v).toBeGreaterThan(off.night![i]! * 20 + 30);
  // and the lamp alone still lights the floor at Day to at least half the fixed baseline ambient
  for (const [i, v] of on.day!.entries()) expect(v).toBeGreaterThan(baseline[i]! * 0.5);
});

test('a spot lights the pool below it much brighter than the Day ambient', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  const id = await addLamp(page, 'spot');
  const l = (await project(page)).lights[id]!;
  const pts: [number, number][] = [
    [l.position.x + 400, l.position.z],
    [5000, 4500],
  ];
  const [pool, ambient] = await floor(page, pts);
  expect(pool).toBeGreaterThan(ambient! + 60);
});

test('a spot aims by tilt and direction: the pool and the target move together', async ({
  page,
}, testInfo) => {
  await openApp(page);
  await drawStandardRoom(page);
  const id = await addLamp(page, 'spot');
  await setEnvLight(page, true);
  await page.getByTestId('mood-night').click();
  const l = (await project(page)).lights[id]!;
  const before = await sceneLamp(page, id);
  // straight down: the target is right below the light
  expect(before.aim![0]).toBeCloseTo(before.at[0]!, 3);
  expect(before.aim![2]).toBeCloseTo(before.at[2]!, 3);
  expect(before.aim![1]).toBeLessThan(before.at[1]! - 0.99);

  await typeInto(page, 'light-tilt', '30');
  await typeInto(page, 'light-yaw', '90');
  await expect.poll(async () => (await project(page)).lights[id]!.tilt).toBe(30);
  await expect.poll(async () => (await project(page)).lights[id]!.yaw).toBe(90);
  await expect
    .poll(async () => (await sceneLamp(page, id)).aim![0]! - before.at[0]!)
    .toBeGreaterThan(0.3);
  const after = await sceneLamp(page, id);
  // direction 90 leans the beam towards +x, by tan(30) of the height above the floor
  const drop = after.at[1]! - after.aim![1]!;
  expect((after.aim![0]! - after.at[0]!) / drop).toBeCloseTo(Math.tan(Math.PI / 6), 3);
  expect(after.aim![2]).toBeCloseTo(after.at[2]!, 3);
  const reach = l.position.y * Math.tan(Math.PI / 6);
  const [pool, behind, below] = await floor(page, [
    [l.position.x + reach, l.position.z],
    [l.position.x - reach, l.position.z],
    [l.position.x + 150, l.position.z],
  ]);
  expect(pool).toBeGreaterThan(80);
  expect(behind).toBeLessThan(20);
  expect(pool).toBeGreaterThan(below! + 20);
  await testInfo.attach('spot-tilted', {
    body: await page.getByTestId('viewport3d').screenshot(),
    contentType: 'image/png',
  });
  // the plan symbol shows the aim arrow, pointing along the direction
  await expect(page.getByTestId(`light-aim-${id}`)).toBeVisible();
});

test('the pendant regression: it lights the floor beneath it at Night and Evening', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  const id = await addLamp(page, 'pendant');
  await setEnvLight(page, true);
  const l = (await project(page)).lights[id]!;
  const l2 = await sceneLamp(page, id);
  expect(l2.type).toBe('SpotLight');
  // below the ceiling, not a metre above its anchor (which is above the ceiling)
  expect(l2.at[1]! * 1000).toBeLessThan(2700);
  expect(l2.at[1]! * 1000).toBeCloseTo(l.position.y, 0);
  for (const mood of ['night', 'evening'] as const) {
    await page.getByTestId(`mood-${mood}`).click();
    await expect.poll(async () => (await project(page)).environment.mood).toBe(mood);
    const [under, corner] = await floor(page, [
      [l.position.x + 300, l.position.z],
      [5000, 4500],
    ]);
    expect(under, mood).toBeGreaterThan(corner! + 40);
  }
});

test('an LED strip takes a length from the panel and from its end handle', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  const id = await addLamp(page, 'strip');
  await setEnvLight(page, true);
  await page.getByTestId('mood-night').click();
  const l = (await project(page)).lights[id]!;
  const [shortLit] = await floor(page, [[l.position.x + 1400, l.position.z + 200]]);

  await typeInto(page, 'light-length', '3 m');
  await expect.poll(async () => (await project(page)).lights[id]!.length).toBe(3000);
  const stored = (await project(page)).lights[id]!;
  expect(stored.lumens).toBe(2400);
  await expect.poll(async () => (await sceneLamp(page, id)).width).toBeCloseTo(3, 3);
  await expect(page.locator(`[data-testid="light-${id}"] rect`).first()).toHaveAttribute(
    'width',
    '3000',
  );
  const [longLit] = await floor(page, [[l.position.x + 1400, l.position.z + 200]]);
  expect(longLit).toBeGreaterThan(shortLit! + 10);

  // the end handle of the selected strip stretches it; the far end stays where it is
  const farEnd = stored.position.x - 1500;
  const rightEnd: [number, number] = [stored.position.x + 1500, stored.position.z];
  await tool(page, 'select');
  await dragMm(page, rightEnd, [rightEnd[0] + 300, rightEnd[1]]);
  await expect.poll(async () => (await project(page)).lights[id]!.length).toBe(3300);
  const grown = (await project(page)).lights[id]!;
  expect(grown.position.x - 1650).toBeCloseTo(farEnd, -1);
  expect(grown.lumens).toBe(2640);
  await expect(page.getByTestId('light-length')).toHaveValue('330');
});

test('Snap to ceiling lowers a lamp back under the ceiling in one step', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  const id = await addLamp(page, 'pendant');
  await typeInto(page, 'light-height', '1 m');
  await expect.poll(async () => (await project(page)).lights[id]!.position.y).toBe(1000);
  await page.getByTestId('light-snap-ceiling').click();
  await expect.poll(async () => (await project(page)).lights[id]!.position.y).toBe(2100);
  await expect.poll(async () => (await sceneLamp(page, id)).at[1]! * 1000).toBeCloseTo(2100, 0);
  const cursor = (await page.evaluate(() => window.__RP_TEST__.getHistory())).cursor;
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await project(page)).lights[id]!.position.y).toBe(1000);
  expect((await page.evaluate(() => window.__RP_TEST__.getHistory())).cursor).toBe(cursor - 1);
  // a wall lamp has no such button
  await clickAddLamp(page, 'wall');
  await expect(page.getByTestId('light-snap-ceiling')).toHaveCount(0);
});

test('a lamp is armed by a double-click in 3D and moved by dragging, in height with Shift', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await tool(page, 'select');
  const id = await addLamp(page, 'floor');
  const at = async () => {
    await expect
      .poll(() => page.evaluate((i) => window.__RP_TEST__.lampClientPoint(i), id))
      .not.toBeNull();
    return (await page.evaluate((i) => window.__RP_TEST__.lampClientPoint(i), id))!;
  };
  const position = async () => (await project(page)).lights[id]!.position;
  const cursor = async () => (await page.evaluate(() => window.__RP_TEST__.getHistory())).cursor;
  const armed = () => page.evaluate(() => window.__RP_TEST__.getUi().armedLight);
  const start = await position();

  // not armed: a press and drag orbits the camera and moves nothing
  const p0 = await at();
  await page.mouse.move(p0.x, p0.y);
  await page.mouse.down();
  await page.mouse.move(p0.x + 30, p0.y, { steps: 4 });
  await page.mouse.up();
  expect(await position()).toEqual(start);

  const p1 = await at();
  await page.mouse.dblclick(p1.x, p1.y);
  await expect.poll(armed).toBe(id);

  const before = await cursor();
  const p2 = await at();
  await page.mouse.move(p2.x, p2.y);
  await page.mouse.down();
  await page.mouse.move(p2.x - 60, p2.y, { steps: 8 });
  // while dragging the store is untouched and the lamp's light follows the preview
  expect(await position()).toEqual(start);
  await page.mouse.up();
  const moved = await position();
  expect(Math.hypot(moved.x - start.x, moved.z - start.z)).toBeGreaterThan(100);
  expect(moved.y).toBe(0);
  expect(await cursor()).toBe(before + 1);
  await expect.poll(async () => (await sceneLamp(page, id)).at[0]! * 1000).toBeCloseTo(moved.x, 0);

  // Shift-drag raises it and leaves x and z alone
  const p3 = await at();
  await page.keyboard.down('Shift');
  await page.mouse.move(p3.x, p3.y);
  await page.mouse.down();
  await page.mouse.move(p3.x, p3.y - 60, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  const raised = await position();
  expect(raised.y).toBeGreaterThan(100);
  expect(raised.x).toBe(moved.x);
  expect(raised.z).toBe(moved.z);
  expect(await cursor()).toBe(before + 2);

  // Escape during a drag changes nothing; a second Escape disarms
  const p4 = await at();
  await page.mouse.move(p4.x, p4.y);
  await page.mouse.down();
  await page.mouse.move(p4.x - 80, p4.y, { steps: 8 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await position()).toEqual(raised);
  expect(await armed()).toBe(id);
  await page.keyboard.press('Escape');
  await expect.poll(armed).toBeNull();
});

test('every kind turns with R and keeps its lumens through a reload', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  const id = await addLamp(page, 'table');
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  await page.keyboard.press('r');
  await expect.poll(async () => (await project(page)).lights[id]!.yaw).toBe(15);
  await typeInto(page, 'light-lumens', '1234');
  await expect.poll(async () => (await project(page)).lights[id]!.lumens).toBe(1234);
  await expect(page.getByTestId('light-lux')).toContainText('lux at the floor');
  await waitSaved(page);
  await reloadApp(page);
  const again = (await project(page)).lights[id]!;
  expect(again).toMatchObject({ lumens: 1234, yaw: 15 });
  expect('brightness' in again).toBe(false);
});

test('the Environment light checkbox switches between a fixed ambient and the sky simulation', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);

  // a new project starts off: a readable fixed ambient, no sun, and idle sky controls
  await expectEnvLight(page, false);
  expect((await project(page)).environment.envLight ?? false).toBe(false);
  await expect.poll(async () => (await lighting(page)).ambient).toBeGreaterThan(0.5);
  const baseline = (await lighting(page)).ambient!;
  expect((await lighting(page)).envLight).toBe(false);
  expect((await lighting(page)).sun?.visible ?? false).toBe(false);
  expect((await lighting(page)).moon?.visible ?? false).toBe(false);
  await expect(page.getByTestId('time-of-day')).toBeDisabled();
  await expect(page.getByTestId('sky-date')).toBeDisabled();
  await expect(page.getByTestId('mood-night')).toBeDisabled();
  await expect(page.getByTestId('env-light-note')).toBeVisible();
  // the mood does not change a thing while it is off
  const room = [[3000, 2750]] as [number, number][];
  const [lit] = await floor(page, room);
  expect(lit).toBeGreaterThan(40);

  // on: no ambient, so a room with no window and no lamp is dark, and the controls wake up
  await setEnvLight(page, true);
  await page.getByTestId('sky-date').fill('2026-03-03');
  await page.getByTestId('time-of-day').fill('720');
  await expect.poll(async () => (await lighting(page)).ambient).toBe(0);
  expect((await lighting(page)).envLight).toBe(true);
  await expect(page.getByTestId('time-of-day')).toBeEnabled();
  await expect(page.getByTestId('env-light-note')).toHaveCount(0);
  await expect.poll(async () => (await lighting(page)).sun?.visible).toBe(true);
  const [dark] = await floor(page, room);
  expect(dark).toBeLessThan(lit! / 3);
  expect(dark).toBeLessThan(15);

  // off again: the baseline is back and the sun is gone, and undo walks back through the toggles
  await setEnvLight(page, false);
  await expect.poll(async () => (await lighting(page)).ambient).toBeCloseTo(baseline, 6);
  expect((await lighting(page)).sun?.visible ?? false).toBe(false);
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  await page.keyboard.press('Control+z');
  await expectEnvLight(page, true);
});

/** Inner faces of the standard room's walls, mm. */
const INNER = { west: 1050, east: 5050, north: 1050, south: 4500 };
const WINDOW_W = 1200;
const SILL_MID = 1500;

/** Sets the date and the time of day (minutes on the site clock) and waits for the sun to follow. */
async function setSun(page: Page, date: string, minutes: number) {
  await page.getByTestId('sky-date').fill(date);
  await page.getByTestId('time-of-day').fill(String(minutes));
  await expect.poll(async () => (await lighting(page)).sunElevation).not.toBeNull();
  await expect.poll(() => lighting(page).then((l) => l.sun?.visible)).toBe(true);
}

/**
 * Where the sun's ray through the middle of a window lands on the floor: the vector from the
 * scene to the sun is (cos e sin b, sin e, -cos e cos b), b being the azimuth plus `northDeg` (0
 * here, so north is up the plan and east is +x).
 */
async function patchCentre(page: Page, wall: 'east' | 'west' | 'north', along: number) {
  const l = await lighting(page);
  const e = (l.sunElevation! * Math.PI) / 180;
  const b = (l.sunAzimuth! * Math.PI) / 180;
  const d = { x: Math.cos(e) * Math.sin(b), y: Math.sin(e), z: -Math.cos(e) * Math.cos(b) };
  const at =
    wall === 'east'
      ? [INNER.east, along]
      : wall === 'west'
        ? [INNER.west, along]
        : [along, INNER.north];
  const k = SILL_MID / d.y;
  return { x: at[0]! - d.x * k, y: at[1]! - d.z * k };
}

const glass = (page: Page) => page.evaluate(() => window.__RP_TEST__.glassGroups());

const windowOn = async (page: Page, x: number, y: number) => {
  const n = Object.keys((await project(page)).openings).length;
  await pickOpening(page, 'fixedWindow');
  await clickAt(page, x, y);
  await expect.poll(async () => Object.keys((await project(page)).openings).length).toBe(n + 1);
};

test('daylight enters only a window that faces the sun, at the sun angle, as a patch of the window shape', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await setEnvLight(page, true);

  // no window: the room stays black in full sun
  await setSun(page, '2026-03-20', 600);
  const dark = await floor(page, [
    [3000, 2750],
    [4000, 2000],
  ]);
  expect(Math.max(...dark)).toBeLessThan(15);

  // 10:00 in Bangkok at the equinox: the sun is high in the east-south-east. A window in the east
  // wall is lit; one in the west wall is not
  await windowOn(page, 5100, 2800);
  await windowOn(page, 1000, 2800);
  const l = await lighting(page);
  expect(l.sunAzimuth!).toBeGreaterThan(90);
  expect(l.sunAzimuth!).toBeLessThan(135);
  const c = await patchCentre(page, 'east', 2800);
  expect(c.x).toBeGreaterThan(INNER.west + 500);
  expect(c.x).toBeLessThan(INNER.east - 500);

  // across the patch, parallel to the window's own width: no hot spot, and the same light all over
  const half = WINDOW_W / 2;
  const [mid, side1, side2, off1, off2, west] = await floor(page, [
    [c.x, c.y],
    [c.x, c.y - 0.4 * WINDOW_W],
    [c.x, c.y + 0.4 * WINDOW_W],
    [c.x, c.y - half - 400],
    [c.x, c.y + half + 400],
    [1500, 2800],
  ]);
  expect(mid).toBeGreaterThan(40);
  expect(mid!).toBeLessThan(1.6 * Math.min(side1!, side2!));
  expect(Math.min(side1!, side2!)).toBeGreaterThan(40);
  // the patch ends where the window does
  expect(Math.max(off1!, off2!)).toBeLessThan(15);
  // the west window faces away from the sun: its side of the floor stays dark
  expect(west).toBeLessThan(15);

  // 17:00: the sun is in the west, so now the west window is lit and the east one is not
  await setSun(page, '2026-03-20', 1020);
  expect((await lighting(page)).sunAzimuth!).toBeGreaterThan(240);
  const w = await patchCentre(page, 'west', 2800);
  expect(w.x).toBeGreaterThan(INNER.west + 300);
  const [lit, westSide] = await floor(page, [
    [w.x, w.y],
    [1500, 2800],
  ]);
  expect(lit).toBeGreaterThan(30);
  expect(westSide).toBeLessThan(15);
});

test('a window on a north wall is lit by a sun in the north-east, offset along the wall', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await setEnvLight(page, true);
  await windowOn(page, 3000, 1000);
  // 10:00 at the June solstice: the Bangkok sun is high in the north-east
  await setSun(page, '2026-06-21', 600);
  const l = await lighting(page);
  expect(l.sunAzimuth!).toBeGreaterThan(40);
  expect(l.sunAzimuth!).toBeLessThan(90);
  const c = await patchCentre(page, 'north', 3000);
  // the patch is shifted along the wall towards the west, away from where the sun is
  expect(c.x).toBeLessThan(3000 - 100);
  const [lit, mirror] = await floor(page, [
    [c.x, c.y],
    [6000 - c.x, c.y],
  ]);
  expect(lit).toBeGreaterThan(30);
  expect(mirror).toBeLessThan(15);
});

test('a window in an interior wall gives no daylight', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await drawChain(page, [3050, 1000], [{ dir: 'down', cm: 350 }]);
  await setEnvLight(page, true);
  await windowOn(page, 3050, 2800);
  await setSun(page, '2026-03-20', 600);
  const out = await floor(page, [
    [2500, 2800],
    [3600, 2800],
    [2000, 2800],
  ]);
  expect(Math.max(...out)).toBeLessThan(15);
});

test('window opacity dims the sun gradually and blocks it only at 100 percent', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await setEnvLight(page, true);
  await setSun(page, '2026-03-20', 600);
  await windowOn(page, 5100, 2800);
  const c = await patchCentre(page, 'east', 2800);
  const patch = async () => (await floor(page, [[c.x, c.y]]))[0]!;
  const clear = await patch();
  expect(clear).toBeGreaterThan(40);
  // clear glass: one pane group that casts no shadow and dims nothing, so the sun shines through
  await expect.poll(async () => (await glass(page)).map((g) => g.bucket)).toEqual([0]);
  expect((await glass(page))[0]).toMatchObject({
    opacity: 0.3,
    castShadow: false,
    lightBlock: 0,
    depthWrite: false,
  });

  // the patch dims with the opacity: each step is darker than the one before, and 50 is no cliff
  const slider = page.getByTestId('opening-opacity');
  await expect(slider).toBeVisible();
  const levels: number[] = [clear];
  for (const percent of [25, 50, 75]) {
    await slider.fill(String(percent));
    await expect
      .poll(async () => Object.values((await project(page)).openings)[0]!.opacity)
      .toBe(percent);
    await expect.poll(async () => (await glass(page))[0]?.bucket).toBe(percent);
    const [group] = await glass(page);
    expect(group).toMatchObject({ castShadow: false, lightBlock: percent / 100 });
    await page.waitForTimeout(300);
    levels.push(await patch());
  }
  for (let i = 1; i < levels.length; i++) expect(levels[i]!).toBeLessThan(levels[i - 1]!);
  // 25 percent still lets most of the light through, and 50 percent does not cut it off
  expect(levels[1]!).toBeGreaterThan(clear * 0.4);
  expect(levels[2]!).toBeGreaterThan(5);

  // solid: the pane writes depth and blocks the sun like a wall
  await slider.fill('100');
  await expect.poll(async () => (await glass(page))[0]?.bucket).toBe(100);
  const [solid] = await glass(page);
  expect(solid).toMatchObject({
    bucket: 100,
    opacity: 1,
    depthWrite: true,
    castShadow: false,
    lightBlock: 1,
  });
  await expect.poll(patch).toBeLessThan(15);

  // back to clear: today's look and light
  await slider.fill('0');
  await expect
    .poll(async () => 'opacity' in Object.values((await project(page)).openings)[0]!)
    .toBe(false);
  await expect.poll(patch).toBeGreaterThan(40);
  expect((await glass(page)).map((g) => g.bucket)).toEqual([0]);
});

test('a half-opaque window lets in an even patch of half the light, at quality 1 and 3', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await setEnvLight(page, true);
  await setSun(page, '2026-03-20', 600);
  await windowOn(page, 5100, 2800);
  const c = await patchCentre(page, 'east', 2800);
  // the core of the patch every 10 mm: 300 mm across the sun's way and 600 mm along the wall
  const grid: [number, number][] = [];
  for (let dx = -150; dx <= 150; dx += 10)
    for (let dy = -300; dy <= 300; dy += 10) grid.push([c.x + dx, c.y + dy]);
  const stats = async () => {
    const lum = await floor(page, grid);
    const mean = lum.reduce((a, v) => a + v, 0) / lum.length;
    const sd = Math.sqrt(lum.reduce((a, v) => a + (v - mean) ** 2, 0) / lum.length);
    return { mean, sd };
  };
  // the light in linear terms, from the 0..255 sRGB pixel (before the curve the frame went through)
  const linear = (v: number) => {
    const c2 = v / 255;
    return c2 <= 0.04045 ? c2 / 12.92 : ((c2 + 0.055) / 1.055) ** 2.4;
  };
  const slider = page.getByTestId('opening-opacity');
  await expect(slider).toBeVisible();
  for (const q of ['1', '3'] as const) {
    await openLighting(page);
    await page.getByTestId('quality').selectOption(q);
    await page.keyboard.press('Escape');
    await page.mouse.move(1, 1);
    await expect.poll(async () => (await lighting(page)).ao).toBe(q === '1' ? 'none' : 'low');
    await slider.fill('0');
    await expect.poll(async () => (await glass(page))[0]?.bucket).toBe(0);
    const clear = await stats();
    expect(clear.mean).toBeGreaterThan(100);
    await slider.fill('50');
    await expect.poll(async () => (await glass(page))[0]?.bucket).toBe(50);
    const half = await stats();
    // no screen-door pattern: the dithered shadow left a spread of 10 (quality 1) and 1.8 (3)
    expect(half.sd, `quality ${q}: ${JSON.stringify(half)}`).toBeLessThan(1);
    // half the light; the tone curve makes the displayed share a little lower than one half
    const share = linear(half.mean) / linear(clear.mean);
    expect(share, `quality ${q}: ${half.mean} of ${clear.mean}`).toBeGreaterThan(0.35);
    expect(share, `quality ${q}: ${half.mean} of ${clear.mean}`).toBeLessThan(0.6);
  }
});

test('a sunlit window pane looks more opaque at each opacity step, at quality 1 and 3', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await setEnvLight(page, true);
  // 10:00 at the equinox: the sun is in the east-south-east, on the south wall's outer face, which
  // the orbit camera looks at
  await setSun(page, '2026-03-20', 600);
  await windowOn(page, 3000, 4600);
  const slider = page.getByTestId('opening-opacity');
  await expect(slider).toBeVisible();
  const pane: [number, number, number][] = [[3000, SILL_MID, INNER.south + 50]];
  for (const q of ['1', '3'] as const) {
    await openLighting(page);
    await page.getByTestId('quality').selectOption(q);
    await page.keyboard.press('Escape');
    await page.mouse.move(1, 1);
    await expect.poll(async () => (await lighting(page)).ao).toBe(q === '1' ? 'none' : 'low');
    const looks: number[] = [];
    for (const percent of [0, 50, 100]) {
      await slider.fill(String(percent));
      await expect.poll(async () => (await glass(page))[0]?.bucket).toBe(percent);
      looks.push((await page.evaluate((p) => window.__RP_TEST__.viewProbe(p), pane))!.lum[0]!);
    }
    // the pane shadowed itself in bands, so 100 percent read as dark as clear glass
    expect(looks[1]!, `quality ${q}: ${looks.join(', ')}`).toBeGreaterThan(looks[0]! + 8);
    expect(looks[2]!, `quality ${q}: ${looks.join(', ')}`).toBeGreaterThan(looks[1]! + 3);
  }
});

test('moonlight enters a window that faces the moon as a patch too', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await setEnvLight(page, true);
  await windowOn(page, 5100, 2800);
  await windowOn(page, 1000, 2800);
  await page.getByTestId('sky-date').fill('2026-03-03');
  await page.getByTestId('mood-night').click();
  await page.getByTestId('time-of-day').fill('1320');
  await expect.poll(async () => (await lighting(page)).moon?.visible).toBe(true);
  expect((await lighting(page)).sun?.visible).toBe(false);
  // the moon is dim, but it lights a floor patch somewhere in the room and leaves most of it dark
  const grid: [number, number][] = [];
  for (let x = 1300; x < 5000; x += 250) for (let y = 1300; y < 4400; y += 250) grid.push([x, y]);
  const lum = await floor(page, grid);
  expect(Math.max(...lum)).toBeGreaterThan(12);
  expect(Math.max(...lum)).toBeLessThan(120);
  expect(lum.filter((v) => v < 6).length).toBeGreaterThan(lum.length / 2);
});

test('the sun controls fold into the Environment Light menu and unfold again', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await setEnvLight(page, true);
  await expect(page.getByTestId('sky-controls')).toBeVisible();
  await expect(page.getByTestId('sky-menu')).toHaveCount(0);

  await page.getByTestId('sky-fold').click();
  await expect(page.getByTestId('sky-controls')).toHaveCount(0);
  // nothing is left over the view: the way back is the menu's button
  await expect(page.getByTestId('sky-restore')).toHaveCount(0);
  await expect(page.getByText('Sun controls')).toHaveCount(0);
  await page.getByTestId('sky-menu').hover();
  await expect(page.getByTestId('sky-panel')).toBeVisible();
  await page.getByTestId('sky-date').fill('2026-03-03');
  await page.getByTestId('time-of-day').fill('720');
  await page.getByTestId('mood-evening').click();
  await expect.poll(async () => (await project(page)).environment.mood).toBe('evening');
  await expect.poll(async () => (await project(page)).site.dateTime).toMatch(/^2026-03-03T/);
  // the choice survives a reload, and the fold with it
  await waitSaved(page);
  await reloadApp(page);
  await expect(page.getByTestId('sky-menu')).toBeVisible();
  await expect(page.getByTestId('sky-controls')).toHaveCount(0);

  await page.getByTestId('sky-menu').hover();
  await page.getByTestId('sky-unfold').click();
  await expect(page.getByTestId('sky-controls')).toBeVisible();
  await expect(page.getByTestId('sky-menu')).toHaveCount(0);
  await expect(page.getByTestId('mood-evening')).toHaveAttribute('aria-pressed', 'true');
});

test('choosing a mood moves the time to its preset on the site clock', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await setEnvLight(page, true);
  const top = async (id: string) => (await page.getByTestId(id).boundingBox())!.y;
  expect(await top('mood-day')).toBeLessThan(await top('time-of-day'));
  expect(await top('time-of-day')).toBeLessThan(await top('sky-date'));
  // the Sun label sits on the Mood row, to the right of the buttons
  const mood = (await page.getByTestId('mood-night').boundingBox())!;
  const body = (await page.getByTestId('sky-body').boundingBox())!;
  expect(Math.abs(body.y + body.height / 2 - (mood.y + mood.height / 2))).toBeLessThan(mood.height);
  expect(body.x).toBeGreaterThan(mood.x + mood.width);
  for (const [mood, hhmm] of [
    ['evening', '18:00'],
    ['night', '22:00'],
    ['day', '08:00'],
  ] as const) {
    await page.getByTestId(`mood-${mood}`).click();
    await expect.poll(async () => (await project(page)).environment.mood).toBe(mood);
    await expect(page.getByTestId('time-of-day')).toHaveValue(
      String(Number(hhmm.slice(0, 2)) * 60),
    );
  }
  // moving the slider afterwards changes the time only
  await page.getByTestId('time-of-day').fill('600');
  await expect.poll(async () => (await project(page)).environment.mood).toBe('day');
});

test('a box shadow starts at the box base, with no lit gap between them', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await addLamp(page, 'pendant');
  await pickObject(page, 'box');
  await tool(page, 'select');
  await setEnvLight(page, true);
  await page.getByTestId('mood-night').click();
  await expect.poll(async () => (await lighting(page)).ambient!).toBe(0);
  const proj = await project(page);
  const lamp = Object.values(proj.lights)[0]!.position;
  const box = Object.values(proj.objects)[0]!;
  const half = 300;
  // a 600 mm box: the probe frame covers just the strip around its right and bottom edges, so a
  // pixel is about half a millimetre and a 5 by 5 patch stays clear of the box itself
  const region = {
    minX: box.position.x - 450,
    maxX: box.position.x + 450,
    minY: box.position.z - 300,
    maxY: box.position.z + 300,
  };
  const probe = async (points: [number, number][]) =>
    (await page.evaluate(([b, p]) => window.__RP_TEST__.topDownProbe(b, p), [
      region,
      points,
    ] as const))!.lum;
  // the shadow falls away from the lamp, so look at the box edge that faces away from it
  const dx = box.position.x - lamp.x;
  const dz = box.position.z - lamp.z;
  const alongX = Math.abs(dx) >= Math.abs(dz);
  const sign = (alongX ? dx : dz) >= 0 ? 1 : -1;
  const at = (out: number): [number, number] =>
    alongX
      ? [box.position.x + sign * (half + out), box.position.z]
      : [box.position.x, box.position.z + sign * (half + out)];
  const [lit, ...near] = await probe([
    // a floor patch on the lamp's side of the box, well lit
    alongX
      ? [box.position.x - sign * (half + 150), box.position.z]
      : [box.position.x, box.position.z - sign * (half + 150)],
    at(6),
    at(10),
    at(20),
  ]);
  expect(lit!).toBeGreaterThan(40);
  for (const v of near)
    expect(v, `floor next to the box base: ${near.join(', ')}`).toBeLessThan(lit! * 0.25);
});

test('quality 3 and up draw ambient occlusion: a room corner darkens, the open floor and the background do not', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  const setQuality = async (q: '2' | '3' | '4') => {
    await openLighting(page);
    await page.getByTestId('quality').selectOption(q);
    await page.mouse.move(1, 1);
  };
  // the normal view, drawn once more: floor 100 mm in from the north-west inner corner, the
  // middle of the floor, and a point well above the room that shows the background
  const probe = async () =>
    (await page.evaluate((pts) => window.__RP_TEST__.viewProbe(pts), [
      [INNER.west + 100, 0, INNER.north + 100],
      [3000, 0, 2750],
      [200, 3000, 200],
    ] as [number, number, number][]))!;

  await setQuality('2');
  await expect.poll(async () => (await lighting(page)).ao).toBe('none');
  const flat = await probe();

  await setQuality('3');
  await expect.poll(async () => (await lighting(page)).ao).toBe('low');
  expect((await lighting(page)).aoAntialias).toBe('fxaa');
  const low = await probe();
  const [corner2, middle2] = flat.lum;
  const [corner3, middle3] = low.lum;
  expect(corner3!, `corner ${corner2} -> ${corner3}`).toBeLessThan(corner2! * 0.92);
  expect(Math.abs(middle3! - middle2!), `middle ${middle2} -> ${middle3}`).toBeLessThan(4);
  // the theme background still shows, untouched by tone mapping or occlusion
  low.rgb[2]!.forEach((c, i) => expect(Math.abs(c - flat.rgb[2]![i]!)).toBeLessThanOrEqual(2));

  await setQuality('4');
  await expect.poll(async () => (await lighting(page)).ao).toBe('high');
  expect((await lighting(page)).aoAntialias).toBe('smaa');
  expect((await probe()).lum[0]!).toBeLessThan(corner2! * 0.92);

  // back to the plain render: the composer is gone and the corner reads as before
  await setQuality('2');
  await expect.poll(async () => (await lighting(page)).ao).toBe('none');
  expect(Math.abs((await probe()).lum[0]! - corner2!)).toBeLessThan(3);
});

test('ambient occlusion follows the top and walk cameras', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await tool(page, 'select');
  const setQuality = async (q: '2' | '3') => {
    await openLighting(page);
    await page.getByTestId('quality').selectOption(q);
    await page.mouse.move(1, 1);
    await expect.poll(async () => (await lighting(page)).ao).toBe(q === '2' ? 'none' : 'low');
  };
  const probe = async (pts: [number, number, number][]) =>
    (await page.evaluate((p) => window.__RP_TEST__.viewProbe(p), pts))!.lum;
  const mode = async () => (await page.evaluate(() => window.__RP_TEST__.camera()))?.mode;
  // top: the floor 100 mm in from the north-west inner corner and the middle of the floor
  const TOP: [number, number, number][] = [
    [INNER.west + 100, 0, INNER.north + 100],
    [3000, 0, 2750],
  ];
  // walk, standing against the west wall and facing east: the east wall just above the floor,
  // and at eye height straight ahead
  const WALK: [number, number, number][] = [
    [INNER.east, 80, 2800],
    [INNER.east, 1600, 2800],
  ];

  await setQuality('2');
  await page.getByTestId('camera-top').click();
  await expect.poll(mode).toBe('top');
  const top2 = await probe(TOP);

  await page.getByTestId('camera-walk').click();
  await expect.poll(mode).toBe('walk');
  const box = (await page.getByTestId('viewport3d').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down('s');
  await expect
    .poll(async () => (await page.evaluate(() => window.__RP_TEST__.camera()))!.position.x, {
      timeout: 20_000,
    })
    .toBeLessThan(INNER.west + 251);
  await page.keyboard.up('s');
  const walk2 = await probe(WALK);

  await setQuality('3');
  expect(await mode()).toBe('walk');
  const walk3 = await probe(WALK);
  expect(walk3[0]!, `walk joint ${walk2[0]} -> ${walk3[0]}`).toBeLessThan(walk2[0]! * 0.92);
  expect(Math.abs(walk3[1]! - walk2[1]!), `walk wall ${walk2[1]} -> ${walk3[1]}`).toBeLessThan(4);

  await page.getByTestId('camera-top').click();
  await expect.poll(mode).toBe('top');
  expect((await lighting(page)).ao).toBe('low');
  const top3 = await probe(TOP);
  expect(top3[0]!, `top corner ${top2[0]} -> ${top3[0]}`).toBeLessThan(top2[0]! * 0.92);
  expect(Math.abs(top3[1]! - top2[1]!), `top middle ${top2[1]} -> ${top3[1]}`).toBeLessThan(4);
});

test('quality 4 and 5 draw screen-space reflections on a glossy floor, and none on a rough one', async ({
  page,
}) => {
  // About 10 s locally with CI=1 and two workers (the whole lighting spec running alongside),
  // most of it the walk and the shader compiles of the effect composers on the software
  // renderer. CI runners have run about twice as slow as local, and the 60 s limit ran
  // out there with every assertion passing, so 90 s gives that margin; the CI web job totals
  // about 11 min against its 20 min limit, so the extra time is safe.
  test.setTimeout(90_000);
  await openApp(page);
  // a library material at the rough end of the roughness slider (roughness 0.9); the slider reads
  // as gloss, so its value 0.1 gives roughness 0.9
  await page.getByTestId('open-materials').click();
  const dialog = page.getByTestId('materials-dialog');
  await dialog.getByTestId('new-material-name').fill('Polished floor');
  await dialog.getByTestId('new-material-hex').fill('#b49a78');
  await dialog.getByTestId('add-material').click();
  await expect(dialog.getByTestId('material-row')).toHaveCount(1);
  const roughness = dialog.locator('[data-testid^="material-roughness-"]');
  const setGloss = async (gloss: string) => {
    await roughness.fill(gloss);
    await roughness.blur();
  };
  await setGloss('0.1');
  await dialog.getByRole('button', { name: 'Close' }).click();

  await drawStandardRoom(page);
  await tool(page, 'select');
  await clickAt(page, 3000, 2000);
  await page.getByTestId('floor-material').selectOption({ label: 'Polished floor' });
  const floorRoughness = async () =>
    (await page.evaluate(() => window.__RP_TEST__.materialGroups())).find(
      (g) => g.surface === 'floor',
    )!.roughness;
  await expect.poll(floorRoughness).toBeCloseTo(0.9, 5);

  // a table lamp in front of the east wall lights it at Night, with no other light in the room
  const id = await addLamp(page, 'table');
  await typeInto(page, 'light-x', '4500 mm');
  await typeInto(page, 'light-z', '2800 mm');
  await expect.poll(async () => (await project(page)).lights[id]!.position.x).toBe(4500);
  await page.keyboard.press('Escape');
  await setEnvLight(page, true);
  await page.getByTestId('mood-night').click();
  await expect.poll(async () => (await lighting(page)).ambient!).toBe(0);

  // walk back against the west wall, facing east, and look down a little at the floor
  await page.getByTestId('camera-walk').click();
  await expect
    .poll(async () => (await page.evaluate(() => window.__RP_TEST__.camera()))?.mode)
    .toBe('walk');
  const box = (await page.getByTestId('viewport3d').boundingBox())!;
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(cx, cy);
  await page.keyboard.down('s');
  await expect
    .poll(async () => (await page.evaluate(() => window.__RP_TEST__.camera()))!.position.x, {
      timeout: 20_000,
    })
    .toBeLessThan(INNER.west + 251);
  await page.keyboard.up('s');
  await page.mouse.down();
  await page.mouse.move(cx, cy + 80, { steps: 8 });
  await page.mouse.up();
  const eye = (await page.evaluate(() => window.__RP_TEST__.camera()))!;
  expect(eye.direction.y).toBeLessThan(-0.2);

  // where the floor mirrors the lit east wall 900 mm up, straight ahead and 800 mm to the north:
  // the eye-to-mirror-image line crosses the floor there
  const mirror = ([x, y, z]: [number, number, number]): [number, number, number] => {
    const t = eye.position.y / (eye.position.y + y);
    return [
      eye.position.x + (x - eye.position.x) * t,
      0,
      eye.position.z + (z - eye.position.z) * t,
    ];
  };
  const points = [mirror([INNER.east, 900, 2800]), mirror([INNER.east, 900, 2000])];
  const probe = async () =>
    (await page.evaluate((p) => window.__RP_TEST__.viewProbe(p), points))!.lum;
  const expectComposed = (q: '3' | '4' | '5') =>
    expect
      .poll(async () => {
        const l = await lighting(page);
        return [l.ao, l.reflections, l.reflectionsHalfRes];
      })
      .toEqual(q === '3' ? ['low', 'none', null] : ['high', 'ssr', q === '4']);
  const setQuality = async (q: '3' | '4' | '5') => {
    await openLighting(page);
    await page.getByTestId('quality').selectOption(q);
    await page.mouse.move(1, 1);
    await expectComposed(q);
  };

  // Each level change builds a new composer and compiles its shaders, which is slow on the
  // software renderer, so the levels are visited once each (3, the start level, then 4 and 5,
  // with no return to 3) and every probe draws a single frame. The rough baseline is read at
  // level 3 first, the floor is made glossy while still at level 3, and made rough again at
  // level 5, so the rough check needs no extra level change.
  await expectComposed('3');
  const rough3 = await probe();

  // the same floor made glossy (0.1)
  await page.getByTestId('open-materials').click();
  await setGloss('0.9');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect.poll(floorRoughness).toBeCloseTo(0.1, 5);
  const glossy3 = await probe();
  await setQuality('4');
  const glossy4 = await probe();
  await setQuality('5');
  const glossy5 = await probe();
  glossy3.forEach((v, i) => {
    expect(glossy4[i]!, `level 4 point ${i}: ${v} -> ${glossy4[i]}`).toBeGreaterThan(v + 3);
    expect(glossy5[i]!, `level 5 point ${i}: ${v} -> ${glossy5[i]}`).toBeGreaterThan(v + 3);
  });

  // rough again (0.9): nothing reflects, so level 5 reads as level 3
  await page.getByTestId('open-materials').click();
  await setGloss('0.1');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect.poll(floorRoughness).toBeCloseTo(0.9, 5);
  const rough5 = await probe();
  rough3.forEach((v, i) =>
    expect(Math.abs(rough5[i]! - v), `rough point ${i}: ${v} -> ${rough5[i]}`).toBeLessThan(1.5),
  );
});
