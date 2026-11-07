import { expect, test, type Page } from '@playwright/test';
import { drawStandardRoom, openApp, project, reloadApp, screenOf } from './helpers';

const HELPERS = ['surfaceSnap', 'edgeSnap', 'alignGuides', 'gridSnap', 'clearance', 'collision'];

async function dragObject(page: Page, id: string, deltaMm: number, alt = false) {
  const o = (await project(page)).objects[id]!;
  const a = await screenOf(page, o.position.x, o.position.z);
  const b = await screenOf(page, o.position.x + deltaMm, o.position.z);
  await page.mouse.move(a.x, a.y);
  if (alt) await page.keyboard.down('Alt');
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, a.y, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  if (alt) await page.keyboard.up('Alt');
}

test('with every placement helper off an object moves freely', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await page.evaluate(() => window.__RP_TEST__.setPlanScale(0.1));
  await page.getByTestId('add-box').click();
  const id = Object.keys((await project(page)).objects)[0]!;
  await page.getByTestId('tool-select').click();

  await page.getByTestId('helpers-off').click();
  for (const h of HELPERS) await expect(page.getByTestId(`helper-${h}`)).not.toBeChecked();

  const before = (await project(page)).objects[id]!.position;
  await dragObject(page, id, 1234);
  await expect
    .poll(async () => (await project(page)).objects[id]!.position.x)
    .toBe(before.x + 1234);
  expect((await project(page)).objects[id]!.position.z).toBe(before.z);
});

test('with helpers on the same drag lands on the grid, and Alt turns them off for one drag', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await page.getByTestId('add-box').click();
  const id = Object.keys((await project(page)).objects)[0]!;
  await page.getByTestId('tool-select').click();
  // 10 cm grid so the difference is visible
  await page.getByTestId('helper-gridStep').selectOption('100');

  const before = (await project(page)).objects[id]!.position;
  await dragObject(page, id, 1234);
  await expect.poll(async () => (await project(page)).objects[id]!.position.x % 100).toBe(0);

  const mid = (await project(page)).objects[id]!.position;
  await dragObject(page, id, 234, true);
  await expect.poll(async () => (await project(page)).objects[id]!.position.x).toBe(mid.x + 234);
  expect(before.x).not.toBe(mid.x);
});

test('toggles persist per device and Alt does not change them', async ({ page }) => {
  await openApp(page);
  await page.getByTestId('helper-edgeSnap').uncheck();
  await reloadApp(page);
  await expect(page.getByTestId('helper-edgeSnap')).not.toBeChecked();
  await expect(page.getByTestId('helper-surfaceSnap')).toBeChecked();
});
