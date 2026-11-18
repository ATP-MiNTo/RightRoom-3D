import { expect, test, type Page } from '@playwright/test';
import { drawStandardRoom, openApp, project, reloadApp, waitSaved } from './helpers';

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
