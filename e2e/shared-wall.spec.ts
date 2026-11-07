import { expect, test } from '@playwright/test';
import { clickAt, drawStandardRoom, openApp, project, tool } from './helpers';

test('two rooms sharing a wall both resize when that wall moves 20 cm', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);

  // Dividing wall from the middle of the top wall to the middle of the bottom wall.
  // Alt skips snapping, so the divider stays on x = 3000 instead of jumping to the wall midpoint.
  await tool(page, 'wall');
  await page.keyboard.down('Alt');
  await clickAt(page, 3000, 1000);
  await clickAt(page, 3000, 4600);
  await page.keyboard.up('Alt');
  await expect.poll(async () => Object.keys((await project(page)).rooms).length).toBe(2);

  const widths = async () => {
    const out: Record<string, string[]> = {};
    for (const el of await page.locator('[data-testid^="dim-"]').all()) {
      const id = (await el.getAttribute('data-testid'))!.split('-')[1]!;
      (out[id] ??= []).push((await el.textContent())!);
    }
    return Object.values(out).map((t) => t.filter((x) => x !== '350 cm').sort());
  };
  expect((await widths()).map((w) => w.join()).sort()).toEqual(['190 cm,190 cm', '200 cm,200 cm']);

  // Select the shared wall and move it 20 cm.
  await tool(page, 'select');
  await clickAt(page, 3000, 2800);
  await expect(page.getByTestId('wall-panel')).toBeVisible();
  await page.getByTestId('wall-offset').fill('20');
  await page.getByTestId('wall-offset').press('Enter');

  await expect
    .poll(async () => (await widths()).map((w) => w.join()).sort())
    .toEqual(['180 cm,180 cm', '210 cm,210 cm']);
  expect(Object.keys((await project(page)).walls)).toHaveLength(7);
});
