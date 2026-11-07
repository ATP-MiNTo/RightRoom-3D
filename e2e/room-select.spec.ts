import { expect, test } from '@playwright/test';
import { clickAt, drawStandardRoom, openApp, project, screenOf, tool } from './helpers';

test('clicking a room selects it, and renaming it updates the project and the wall panel', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await tool(page, 'select');
  await clickAt(page, 3000, 2000);

  await expect(page.getByTestId('room-panel')).toBeVisible();
  await expect(page.locator('.room-selected')).toHaveCount(1);
  await expect(page.getByTestId('room-name')).toHaveValue('Room 1');
  await expect(page.getByTestId('room-width')).toHaveText('400 cm');
  await expect(page.getByTestId('room-depth')).toHaveText('350 cm');
  await expect(page.getByTestId('room-area')).toHaveText('14.00 m²');

  await page.getByTestId('room-name').fill('Kitchen');
  await page.getByTestId('room-name').press('Enter');
  await expect
    .poll(async () => Object.values((await project(page)).rooms).map((r) => r.name))
    .toEqual(['Kitchen']);

  await clickAt(page, 3000, 1000);
  await expect(page.getByTestId('wall-panel')).toBeVisible();
  await expect(page.getByTestId('wall-grow').locator('option')).toHaveText([
    'Automatic (Outside)',
    'Both sides',
    'Outside',
    'Kitchen side',
  ]);
});

test('dragging on a room pans the plan and does not select it', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await tool(page, 'select');
  const before = await screenOf(page, 3000, 2000);
  const a = await screenOf(page, 2500, 2000);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 60, a.y + 30, { steps: 6 });
  await page.mouse.up();
  const after = await screenOf(page, 3000, 2000);
  expect(Math.round(after.x - before.x)).toBe(60);
  expect(Math.round(after.y - before.y)).toBe(30);
  await expect(page.getByTestId('room-panel')).toHaveCount(0);
  await expect(page.locator('.room-selected')).toHaveCount(0);
});

test('Delete with a room selected keeps every wall, and Escape clears the selection', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await tool(page, 'select');
  await clickAt(page, 3000, 2000);
  await expect(page.getByTestId('room-panel')).toBeVisible();
  await page.keyboard.press('Delete');
  expect(Object.keys((await project(page)).walls)).toHaveLength(4);
  expect(Object.keys((await project(page)).rooms)).toHaveLength(1);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('room-panel')).toHaveCount(0);
});
