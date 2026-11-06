import { expect, test } from '@playwright/test';
import { clickAt, drawStandardRoom, openApp, project, tool } from './helpers';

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
  await tool(page, 'opening');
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
