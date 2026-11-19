import { expect, test } from '@playwright/test';
import {
  clickAt,
  dragMm,
  drawStandardRoom,
  openApp,
  project,
  reloadApp,
  tool,
  pickOpening,
} from './helpers';

test('a room drawn by typed lengths measures 400 x 350 cm on its inner faces', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);

  const p = await project(page);
  expect(Object.keys(p.walls)).toHaveLength(4);
  expect(Object.keys(p.rooms)).toHaveLength(1);

  // Measure inner corner to inner corner: walls are 10 cm thick, centre line starts at (1000, 1000).
  await tool(page, 'measure');
  await clickAt(page, 1050, 1050);
  await clickAt(page, 5050, 1050);
  await expect(page.getByTestId('measure-distance')).toHaveText('400 cm');

  await clickAt(page, 1050, 1050);
  await clickAt(page, 1050, 4550);
  await expect(page.getByTestId('measure-distance')).toHaveText('350 cm');

  await clickAt(page, 1050, 1050);
  await clickAt(page, 5050, 4550);
  await expect(page.getByTestId('measure-dx')).toHaveText('400 cm');
  await expect(page.getByTestId('measure-dy')).toHaveText('350 cm');
  await expect(page.getByTestId('measure-readout')).toContainText('400 cm');
});

test('dimension labels show the inner length of every wall', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  const labels = await page.locator('[data-testid^="dim-"]').allTextContents();
  expect(labels.sort()).toEqual(['350 cm', '350 cm', '400 cm', '400 cm']);
});

test('doors and windows are placed on a wall and edited', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await pickOpening(page, 'swingDoor');
  await clickAt(page, 3000, 1000);
  await expect(page.getByTestId('opening-panel')).toBeVisible();
  await page.getByTestId('opening-width').fill('100');
  await page.getByTestId('opening-width').press('Enter');
  await expect
    .poll(
      async () =>
        Object.values(
          ((await project(page)) as unknown as { openings: Record<string, { width: number }> })
            .openings,
        )[0]?.width,
    )
    .toBe(1000);
});

test('a door is dragged along its wall and stops at the wall end', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  const openings = async () =>
    Object.values(
      (
        (await project(page)) as unknown as {
          openings: Record<string, { offset: number; width: number }>;
        }
      ).openings,
    );
  await pickOpening(page, 'swingDoor');
  await clickAt(page, 3000, 1000);
  await expect.poll(async () => (await openings()).length).toBe(1);
  const start = (await openings())[0]!;
  const seq = await page.evaluate(() => window.__RP_TEST__.getHistory().cursor);

  await tool(page, 'select');
  await dragMm(page, [3000, 1000], [3600, 1000]);
  await expect.poll(async () => (await openings())[0]!.offset).toBeCloseTo(start.offset + 600, -2);
  expect(await page.evaluate(() => window.__RP_TEST__.getHistory().cursor)).toBe(seq + 1);

  // the wall is 4100 mm long (centre line from x = 1000), so a far drag stops at its end
  const moved = (await openings())[0]!;
  await dragMm(page, [moved.offset + 1000 + moved.width / 2, 1000], [5400, 1000]);
  await expect.poll(async () => (await openings())[0]!.offset).toBe(4100 - moved.width);
});

test('each door and window kind draws a different plan symbol', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  const kinds = [
    'swingDoor',
    'doubleDoor',
    'slidingDoor',
    'fixedWindow',
    'casementWindow',
    'slidingWindow',
  ];
  const signatures: string[] = [];
  for (const kind of kinds) {
    await pickOpening(page, kind);
    await clickAt(page, 3000, 1000);
    const symbol = page.locator(`g.opening[data-opening-kind="${kind}"]`);
    await expect(symbol).toHaveCount(1);
    signatures.push(
      await symbol.evaluate((g) =>
        [...g.querySelectorAll('*')].map((e) => e.getAttribute('class') ?? e.tagName).join(' '),
      ),
    );
    await tool(page, 'select');
    await page.keyboard.press('Delete');
    await expect(symbol).toHaveCount(0);
  }
  expect(new Set(signatures).size).toBe(kinds.length);
});

test('the Opacity field is for windows, commits once on release and undoes', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  const opening = async () =>
    Object.values(
      (
        (await project(page)) as unknown as {
          openings: Record<string, { kind: string; opacity?: number }>;
        }
      ).openings,
    )[0]!;
  const cursor = () => page.evaluate(() => window.__RP_TEST__.getHistory().cursor);

  await pickOpening(page, 'swingDoor');
  await clickAt(page, 3000, 1000);
  await expect(page.getByTestId('opening-panel')).toBeVisible();
  await expect(page.getByTestId('opening-opacity')).toHaveCount(0);

  // the type menu is a select: turning the door into a window shows the field
  await page.getByTestId('opening-kind').selectOption('fixedWindow');
  const slider = page.getByTestId('opening-opacity');
  await expect(slider).toBeVisible();
  await expect(slider).toHaveValue('0');
  const before = await cursor();
  await slider.fill('60');
  await expect.poll(async () => (await opening()).opacity).toBe(60);
  await expect(page.getByTestId('opening-opacity-value')).toHaveText('60%');
  expect(await cursor()).toBe(before + 1);

  // a door has no glass, so turning it back drops the stored value
  await page.getByTestId('opening-kind').selectOption('swingDoor');
  await expect(page.getByTestId('opening-opacity')).toHaveCount(0);
  expect('opacity' in (await opening())).toBe(false);
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await opening()).kind).toBe('fixedWindow');
  await expect.poll(async () => (await opening()).opacity).toBe(60);
});

test('a door shows its gaps to a T wall and a typed gap moves it', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  // a divider from the top wall to the bottom wall; Alt skips snapping so it stays on x = 3000
  await tool(page, 'wall');
  await page.keyboard.down('Alt');
  await clickAt(page, 3000, 1000);
  await clickAt(page, 3000, 4600);
  await page.keyboard.up('Alt');
  await expect.poll(async () => Object.keys((await project(page)).rooms).length).toBe(2);

  // a 90 cm door centred between the left wall and the divider
  await pickOpening(page, 'swingDoor');
  await clickAt(page, 2000, 1000);
  await expect(page.getByTestId('opening-panel')).toBeVisible();
  const offset = async () =>
    Object.values(
      ((await project(page)) as unknown as { openings: Record<string, { offset: number }> })
        .openings,
    )[0]!.offset;
  const start = await offset();

  // the walls are 10 cm thick: the left wall's inner face and the divider's face are 5 cm in
  await expect(page.getByTestId('opening-gap-start')).toHaveValue('50');
  await expect(page.getByTestId('opening-gap-end')).toHaveValue('50');
  await expect(page.getByLabel('Left gap', { exact: true })).toBeVisible();
  await expect(page.getByTestId('opening-gap-label-start')).toHaveText('50 cm');
  await expect(page.getByTestId('opening-gap-label-end')).toHaveText('50 cm');

  const seq = await page.evaluate(() => window.__RP_TEST__.getHistory().cursor);
  await page.getByTestId('opening-gap-start').fill('10');
  await page.getByTestId('opening-gap-start').press('Enter');
  await expect.poll(offset).toBe(start - 400);
  expect(await page.evaluate(() => window.__RP_TEST__.getHistory().cursor)).toBe(seq + 1);
  await expect(page.getByTestId('opening-gap-start')).toHaveValue('10');
  await expect(page.getByTestId('opening-gap-end')).toHaveValue('90');
  await expect(page.getByTestId('opening-gap-label-start')).toHaveText('10 cm');
  await expect(page.getByTestId('opening-gap-label-end')).toHaveText('90 cm');
});

test('the Door swings toggle flips the per-device preference and survives a reload', async ({
  page,
}) => {
  await openApp(page);
  const toggle = page.getByTestId('door-swings-toggle');
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveText('Door swings');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(
    await page.evaluate(
      () => (window.__RP_TEST__.getUi() as unknown as { doorSwings: boolean }).doorSwings,
    ),
  ).toBe(true);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(
    await page.evaluate(
      () => (window.__RP_TEST__.getUi() as unknown as { doorSwings: boolean }).doorSwings,
    ),
  ).toBe(false);

  await reloadApp(page);
  await expect(page.getByTestId('door-swings-toggle')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('door-swings-toggle').click();
  expect(
    await page.evaluate(
      () => (window.__RP_TEST__.getUi() as unknown as { doorSwings: boolean }).doorSwings,
    ),
  ).toBe(true);
});
