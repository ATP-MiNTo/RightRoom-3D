import { expect, test } from '@playwright/test';
import { drawStandardRoom, openApp, project } from './helpers';

test('editing a wall length updates the 3D mesh within 100 ms', async ({ page }) => {
  // Quality 2 draws no effect composer. The suite renders on SwiftShader, where one ambient
  // occlusion frame takes long enough to delay the worker's reply; this spec times the geometry
  // pipeline, not the effects.
  await page.addInitScript(() => localStorage.setItem('rp.quality', '2'));
  await openApp(page);
  await drawStandardRoom(page);
  await page.getByTestId('tool-select').click();
  const wallId = Object.keys((await project(page)).walls)[0]!;
  await page.getByTestId(`wall-${wallId}`).click({ force: true });
  const field = page.getByTestId('wall-length-0');
  await expect(field).toBeVisible();

  for (const cm of ['410', '420', '400']) {
    const before = await page.evaluate(() => window.__RP_TEST__.sceneVersion);
    await field.fill(cm);
    await field.press('Enter');
    await page.waitForFunction((v) => window.__RP_TEST__.sceneVersion > v, before);
    const ms = await page.evaluate(() => window.__RP_TEST__.lastMeshUpdateMs);
    expect(ms).toBeLessThanOrEqual(100);
  }
});
