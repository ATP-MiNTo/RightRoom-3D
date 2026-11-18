import { expect, test } from '@playwright/test';
import { dragMm, drawChain, openApp, project, tool } from './helpers';

test('an L-shaped room with 270 and 240 cm sections renders one clean bulkhead', async ({
  page,
}) => {
  await openApp(page);
  await drawChain(
    page,
    [1000, 1000],
    [
      { dir: 'right', cm: 390 },
      { dir: 'down', cm: 190 },
      { dir: 'left', cm: 200 },
      { dir: 'down', cm: 200 },
      { dir: 'left', cm: 190 },
      { dir: 'up', cm: 390 },
    ],
  );
  await expect.poll(async () => Object.keys((await project(page)).rooms).length).toBe(1);
  const sections = async () => Object.values((await project(page)).ceilings);
  expect(await sections()).toHaveLength(1);
  expect((await sections())[0]!.shape.height).toBe(2700);

  // 240 cm over the lower arm of the L
  await tool(page, 'ceiling');
  await page.getByTestId('ceiling-tool-height').fill('240');
  await page.getByTestId('ceiling-tool-height').press('Enter');
  await dragMm(page, [1050, 2950], [2950, 4950]);

  await expect
    .poll(async () => (await sections()).map((s) => s.shape.height).sort())
    .toEqual([2400, 2700]);
  await expect
    .poll(async () => page.evaluate(() => window.__RP_TEST__.geometryReport()))
    .toMatchObject({ bulkheadCount: 1, bulkheadLength: 1900, ceilingGaps: 0, ceilingOverlaps: 0 });
  const labels = await page.locator('[data-testid^="ceiling-label-"]').allTextContents();
  expect(labels.sort()).toEqual(['240 cm', '270 cm']);

  await expect(page.getByTestId('viewport3d')).toBeVisible();
  await page.getByTestId('viewport3d').screenshot({ path: 'test-results/l-ceiling-3d.png' });
});
