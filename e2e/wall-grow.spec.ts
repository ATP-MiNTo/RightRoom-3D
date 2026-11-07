import { expect, test } from '@playwright/test';
import { clickAt, drawStandardRoom, openApp, project, reloadApp, tool, waitSaved } from './helpers';

test('a thicker outer wall grows outward, and on both sides when asked', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);

  const labels = async () => (await page.locator('[data-testid^="dim-"]').allTextContents()).sort();
  expect(await labels()).toEqual(['350 cm', '350 cm', '400 cm', '400 cm']);

  await tool(page, 'select');
  await clickAt(page, 3000, 1000);
  await expect(page.getByTestId('wall-panel')).toBeVisible();
  await expect(page.getByTestId('wall-grow')).toHaveValue('left');
  await expect(page.getByTestId('wall-grow').locator('option')).toHaveText([
    'Both sides',
    'Outside',
    /side$/,
  ]);

  // Default Outside: the inner size stays 400 x 350.
  await page.getByTestId('wall-thickness').fill('20');
  await page.getByTestId('wall-thickness').press('Enter');
  await expect.poll(async () => await labels()).toEqual(['350 cm', '350 cm', '400 cm', '400 cm']);
  const walls = Object.values((await project(page)).walls);
  expect(walls.filter((w) => w.thickness === 200)).toHaveLength(1);

  // Both sides: the inner depth shrinks by 5 cm when the wall goes from 20 to 30 cm.
  await page.getByTestId('wall-grow').selectOption('both');
  await page.getByTestId('wall-thickness').fill('30');
  await page.getByTestId('wall-thickness').press('Enter');
  await expect.poll(async () => await labels()).toEqual(['345 cm', '345 cm', '400 cm', '400 cm']);

  // The choice survives a reload.
  await expect
    .poll(async () =>
      Object.values((await project(page)).walls).some(
        (w) => (w as { grow?: string }).grow === 'both',
      ),
    )
    .toBe(true);
  await waitSaved(page);
  await reloadApp(page);
  await expect.poll(async () => await labels()).toEqual(['345 cm', '345 cm', '400 cm', '400 cm']);
});
