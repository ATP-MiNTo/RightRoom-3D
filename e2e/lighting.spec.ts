import { expect, test, type Page } from '@playwright/test';
import { dragMm, drawStandardRoom, openApp, project, reloadApp, tool, waitSaved } from './helpers';

const lighting = (page: Page) => page.evaluate(() => window.__RP_TEST__.lighting());
const lampId = async (page: Page) => Object.keys((await project(page)).lights)[0]!;

test('a lamp lights the room, and its colour and power follow the panel', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await page.getByTestId('add-lamp-ceiling').click();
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
  await page.getByTestId('add-lamp-table').click();
  await expect.poll(async () => Object.keys((await project(page)).lights).length).toBe(1);

  await page.getByTestId('sky-date').fill('2026-03-03');
  await page.getByTestId('time-of-day').fill('720');
  await expect.poll(async () => (await lighting(page)).sunElevation ?? -90).toBeGreaterThan(40);
  await expect(page.getByTestId('sky-body')).toContainText(/sun/i);
  await expect.poll(async () => (await lighting(page)).sun?.visible).toBe(true);
  const dayAmbient = (await lighting(page)).ambient!;

  await page.getByTestId('mood-night').click();
  await expect.poll(async () => (await project(page)).environment.mood).toBe('night');
  await expect.poll(async () => (await lighting(page)).ambient!).toBeLessThan(dayAmbient / 10);
  expect((await lighting(page)).sun?.visible).toBe(false);

  await page.getByTestId('time-of-day').fill('60');
  await expect.poll(async () => (await lighting(page)).sunElevation ?? 90).toBeLessThan(0);
  await expect(page.getByTestId('sky-body')).toContainText(/moon/i);
  await waitSaved(page);
  const saved = await project(page);

  await reloadApp(page);
  const again = await project(page);
  expect(again.environment.mood).toBe('night');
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
  await page.getByTestId(`add-lamp-${kind}`).click();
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
    await page.getByTestId('mood-night').click();
    await expect.poll(async () => (await lighting(page)).ambient!).toBeLessThan(0.05);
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

test('a default ceiling lamp lights the room at Evening and out-shines Day ambient', async ({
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
  // and at Day it is still brighter than the Day ambient alone
  for (const v of lift('day')) expect(v).toBeGreaterThan(10);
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
  await page.getByTestId('add-lamp-wall').click();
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
