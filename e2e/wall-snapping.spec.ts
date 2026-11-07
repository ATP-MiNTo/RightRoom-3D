import { expect, test, type Page } from '@playwright/test';
import { clickAt, drawStandardRoom, moveTo, openApp, project, screenOf, tool } from './helpers';

const wallSnap = (page: Page) => page.evaluate(() => window.__RP_TEST__.getWallSnap());

/** Clicks `dx`, `dy` screen pixels away from a plan point, the same distance at every zoom. */
async function clickNear(page: Page, x: number, y: number, dx: number, dy: number): Promise<void> {
  const p = await screenOf(page, x, y);
  await page.mouse.click(p.x + dx, p.y + dy);
}

async function moveNear(page: Page, x: number, y: number, dx: number, dy: number): Promise<void> {
  const p = await screenOf(page, x, y);
  await page.mouse.move(p.x + dx, p.y + dy);
}

const nodesAt = async (page: Page, x: number, y: number) =>
  Object.values((await project(page)).nodes).filter((n) => n.pos.x === x && n.pos.y === y);

test('a wall started a few pixels from a corner reuses that corner', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  const before = Object.keys((await project(page)).nodes).length;

  await tool(page, 'wall');
  await clickNear(page, 1000, 1000, 8, 0);
  await clickAt(page, 1000, 300);

  await expect.poll(async () => Object.keys((await project(page)).nodes).length).toBe(before + 1);
  expect(await nodesAt(page, 1000, 1000)).toHaveLength(1);
  expect(await nodesAt(page, 1000, 300)).toHaveLength(1);
});

test('starting at a wall midpoint creates a T-joint there', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  const before = await project(page);

  await tool(page, 'wall');
  await moveNear(page, 3050, 1000, 0, 5);
  expect((await wallSnap(page))?.kind).toBe('midpoint');
  await page.mouse.down();
  await page.mouse.up();
  await clickAt(page, 3000, 2800);

  await expect
    .poll(async () => Object.keys((await project(page)).walls).length)
    .toBe(Object.keys(before.walls).length + 2);
  const after = await project(page);
  const split = await nodesAt(page, 3050, 1000);
  expect(split).toHaveLength(1);
  expect(Object.keys(after.nodes)).toHaveLength(Object.keys(before.nodes).length + 2);
  const touching = Object.values(after.walls).filter(
    (w) => w.startNodeId === split[0]!.id || w.endNodeId === split[0]!.id,
  );
  expect(touching).toHaveLength(3);
});

test('a typed distance places a point on a wall from the inner face of the corner', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);

  await tool(page, 'wall');
  await moveTo(page, 2000, 1000);
  await expect(page.getByTestId('wall-snap-marker')).toHaveAttribute('data-kind', 'wall');
  await expect(page.getByTestId('wall-snap-label')).toHaveText('95 cm from corner');

  const input = page.getByTestId('wall-length-input');
  await input.fill('120');
  await input.press('Enter');
  await clickAt(page, 2250, 2800);

  await expect.poll(async () => (await nodesAt(page, 2250, 1000)).length).toBe(1);
  expect(await nodesAt(page, 2250, 2800)).toHaveLength(1);
});

test('holding Alt near a corner does not reuse the corner', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  const before = Object.keys((await project(page)).nodes).length;

  await tool(page, 'wall');
  await page.keyboard.down('Alt');
  await moveNear(page, 1000, 1000, 8, 8);
  expect((await wallSnap(page))?.kind).toBe('grid');
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await clickAt(page, 1080, 3000);

  await expect.poll(async () => Object.keys((await project(page)).nodes).length).toBe(before + 2);
  expect(await nodesAt(page, 1000, 1000)).toHaveLength(1);
});

for (const scale of [0.05, 0.5]) {
  test(`snapping uses the same pixel distance at scale ${scale}`, async ({ page }) => {
    await openApp(page);
    await drawStandardRoom(page);
    await page.evaluate(
      ([s]) => {
        window.__RP_TEST__.setPlanScale(s!);
        window.__RP_TEST__.setPlanOrigin(500, 500);
      },
      [scale],
    );
    await tool(page, 'wall');

    await moveNear(page, 1000, 1000, 10, 0);
    expect((await wallSnap(page))?.kind).toBe('node');
    await moveNear(page, 1000, 1000, 0, -16);
    expect((await wallSnap(page))?.kind).not.toBe('node');

    // The input sits 14 px right of and 7 px below the snap marker whatever the zoom.
    const at = await screenOf(page, 2000, 1000);
    await page.mouse.move(at.x, at.y);
    await expect(page.getByTestId('wall-length-input')).toBeVisible();
    const box = (await page.locator('.wall-input').boundingBox())!;
    expect(Math.abs(box.x - (at.x + 14))).toBeLessThan(1.5);
    expect(Math.abs(box.y - (at.y + 7))).toBeLessThan(1.5);
    expect(box.height).toBeLessThan(60);
  });
}

const alignGuides = (page: Page) =>
  page.evaluate(
    () =>
      (window.__RP_TEST__.getUi() as unknown as { helpers: { alignGuides: boolean } }).helpers
        .alignGuides,
  );

test('the length box keeps focus after the first click, so typed digits reach it', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  const guides = await alignGuides(page);

  await page.keyboard.press('w');
  await clickAt(page, 3000, 3000);
  await page.keyboard.type('300');

  const input = page.getByTestId('wall-length-input');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('300');
  expect(await alignGuides(page)).toBe(guides);
});

test('hovering a wall does not take the keyboard, a digit does', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  const guides = await alignGuides(page);

  await tool(page, 'wall');
  await moveTo(page, 2000, 1000);
  await expect(page.getByTestId('wall-length-input')).not.toBeFocused();
  await page.keyboard.type('12');
  await expect(page.getByTestId('wall-length-input')).toBeFocused();
  await expect(page.getByTestId('wall-length-input')).toHaveValue('12');
  expect(await alignGuides(page)).toBe(guides);
});

test('over a wall, Enter places an axis length', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);

  await tool(page, 'wall');
  await clickAt(page, 2000, 1000);
  await moveTo(page, 2600, 1000);
  await expect(page.getByTestId('wall-snap-marker')).toHaveAttribute('data-kind', 'wall');
  await page.keyboard.type('120');
  await expect(page.getByTestId('wall-snap-label')).toContainText(
    'Shift+Enter: 120 cm from corner',
  );
  await page.keyboard.press('Enter');
  // 1200 inner-face length plus one 100 mm thickness from the start.
  await expect.poll(async () => (await nodesAt(page, 3300, 1000)).length).toBe(1);
});

test('over a wall, Shift+Enter places a distance from the corner', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);

  await tool(page, 'wall');
  await clickAt(page, 2000, 1000);
  await moveTo(page, 2600, 1000);
  await page.keyboard.type('120');
  await page.keyboard.press('Shift+Enter');
  await expect.poll(async () => (await nodesAt(page, 2250, 1000)).length).toBe(1);
});
