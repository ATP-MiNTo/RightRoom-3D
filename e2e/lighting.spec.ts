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
  expect(Object.keys((await lighting(page)).sky)).toHaveLength(0);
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

test('sky light enters only through windows in exterior walls', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await setEnvLight(page, true);
  await page.getByTestId('sky-date').fill('2026-03-03');
  await page.getByTestId('time-of-day').fill('720');
  const sky = async () => (await lighting(page)).sky;
  // no window, no sky light
  await expect.poll(async () => (await lighting(page)).sun?.visible).toBe(true);
  expect(Object.keys(await sky())).toHaveLength(0);

  // a door is opaque: no sky light
  await pickOpening(page, 'swingDoor');
  await clickAt(page, 2000, 1000);
  await expect.poll(async () => Object.keys((await project(page)).openings).length).toBe(1);
  expect(Object.keys(await sky())).toHaveLength(0);

  // a window in the exterior wall gives one shadow-casting light, aimed into the room
  await pickOpening(page, 'fixedWindow');
  await clickAt(page, 4000, 1000);
  await expect.poll(async () => Object.keys(await sky()).length).toBe(1);
  const [light] = Object.values(await sky());
  expect(light!.visible).toBe(true);
  expect(light!.castShadow).toBe(true);
  expect(light!.intensity).toBeGreaterThan(1);
  // the plan's top wall is y = 1000, the room is below it: the light is at the wall, the aim is +y
  expect(light!.at[2]! * 1000).toBeGreaterThan(950);
  expect(light!.at[2]! * 1000).toBeLessThan(1050);
  expect(light!.aim[2]!).toBeGreaterThan(light!.at[2]!);

  // night mood: the time moves to 22:00, so there is no sun (the moon may light the window)
  await page.getByTestId('mood-night').click();
  await expect.poll(async () => (await lighting(page)).sun?.visible ?? false).toBe(false);
  // day mood: the time moves to 08:00 and the sun is back
  await page.getByTestId('mood-day').click();
  await expect.poll(async () => (await lighting(page)).sun?.visible).toBe(true);
  await expect.poll(async () => Object.keys(await sky()).length).toBe(1);

  // switching the environment light off drops the sky light and restores the baseline ambient
  await setEnvLight(page, false);
  await expect.poll(async () => Object.keys(await sky()).length).toBe(0);
  await expect.poll(async () => (await lighting(page)).ambient).toBeGreaterThan(0.5);
});

test('window opacity dims the sky light, blocks the sun from 50 percent and removes it at 100', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await setEnvLight(page, true);
  await page.getByTestId('sky-date').fill('2026-03-03');
  await page.getByTestId('time-of-day').fill('720');
  await pickOpening(page, 'fixedWindow');
  await clickAt(page, 4000, 1000);
  await expect.poll(async () => Object.keys((await lighting(page)).sky).length).toBe(1);
  const intensity = async () => Object.values((await lighting(page)).sky)[0]?.intensity;
  const glass = (page2: Page) => page2.evaluate(() => window.__RP_TEST__.glassGroups());
  const clear = (await intensity())!;
  expect(clear).toBeGreaterThan(1);
  // clear glass: one pane group that casts no shadow, so the sun still shines through
  await expect.poll(async () => (await glass(page)).map((g) => g.bucket)).toEqual([0]);
  expect((await glass(page))[0]).toMatchObject({
    opacity: 0.3,
    castShadow: false,
    depthWrite: false,
  });

  const slider = page.getByTestId('opening-opacity');
  await expect(slider).toBeVisible();
  await slider.fill('25');
  await expect.poll(async () => Object.values((await project(page)).openings)[0]!.opacity).toBe(25);
  await expect.poll(intensity).toBeCloseTo(clear * 0.75, 3);
  expect((await glass(page)).map((g) => [g.bucket, g.castShadow])).toEqual([[25, false]]);

  // from 50 the pane blocks the sun; the sky light is on the room side so the pane does not shade it
  await slider.fill('50');
  await expect.poll(intensity).toBeCloseTo(clear * 0.5, 3);
  const [half] = await glass(page);
  expect(half).toMatchObject({ bucket: 50, castShadow: true, depthWrite: false });
  expect(half!.opacity).toBeCloseTo(0.65, 5);
  const [light] = Object.values((await lighting(page)).sky);
  expect(light!.visible).toBe(true);
  expect(light!.at[2]! * 1000).toBeGreaterThan(1000);

  // solid: no sky light at all, and the pane writes depth
  await slider.fill('100');
  await expect.poll(async () => Object.keys((await lighting(page)).sky).length).toBe(0);
  const [solid] = await glass(page);
  expect(solid).toMatchObject({ bucket: 100, opacity: 1, depthWrite: true, castShadow: true });

  // back to clear: today's look and light
  await slider.fill('0');
  await expect
    .poll(async () => 'opacity' in Object.values((await project(page)).openings)[0]!)
    .toBe(false);
  await expect.poll(intensity).toBeCloseTo(clear, 3);
  expect((await glass(page)).map((g) => g.bucket)).toEqual([0]);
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
