import { expect, test, type Page } from '@playwright/test';
import { openApp, openLighting } from './helpers';

const PHONE = { width: 390, height: 844 };

const guardState = (page: Page) =>
  page.evaluate(() => {
    const s = window.__RP_TEST__.getUi();
    return { quality: s.quality, qualityCap: s.qualityCap, guardOff: s.guardOff };
  });

/** How many canvas pixels the 3D view draws per CSS pixel: the level's pixel ratio. */
const pixelRatio = (page: Page) =>
  page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('[data-testid="viewport3d"] canvas')!;
    return c.width / c.clientWidth;
  });

/** 2.2 s of 60 ms frames on the guard's fake clock: over the 50 ms limit for more than 2 s. */
const slowFrames = (page: Page) => page.evaluate(() => window.__RP_TEST__.feedFrames(60, 38));

const storedQuality = (page: Page) => page.evaluate(() => localStorage.getItem('rp.quality'));

async function waitBooted(page: Page) {
  await page.waitForFunction(() => !!window.__RP_TEST__ && window.__RP_TEST__.bootstrapped());
  await expect(page.getByTestId('viewport3d').locator('canvas')).toBeVisible();
}

test('slow frames lower the level in use, the Quality select keeps the choice, and Keep restores it', async ({
  page,
}) => {
  await openApp(page);
  await expect.poll(() => pixelRatio(page)).toBeCloseTo(1, 2);
  await expect(page.getByTestId('quality-guard-notice')).toHaveCount(0);

  await slowFrames(page);
  const notice = page.getByTestId('quality-guard-notice');
  await expect(notice).toBeVisible();
  await expect(notice).toHaveAttribute('role', 'status');
  await expect(notice).toContainText('Quality lowered to 2 to keep the view smooth.');
  expect(await guardState(page)).toEqual({ quality: 3, qualityCap: 2, guardOff: false });
  // the renderer follows the lowered level: level 2 draws at 0.75 of the CSS size
  await expect.poll(() => pixelRatio(page)).toBeCloseTo(0.75, 2);
  // the guard never stores anything
  expect(await storedQuality(page)).toBeNull();

  await openLighting(page);
  const select = page.getByTestId('quality');
  await expect(select).toHaveValue('3');
  await expect(select.locator('option:checked')).toHaveText('3 (lowered to 2)');
  await page.keyboard.press('Escape');
  await page.mouse.move(800, 600);
  await expect(page.getByTestId('lighting-panel')).toBeHidden();

  await page.getByTestId('quality-guard-keep').click();
  await expect(notice).toHaveCount(0);
  expect(await guardState(page)).toEqual({ quality: 3, qualityCap: null, guardOff: true });
  await expect.poll(() => pixelRatio(page)).toBeCloseTo(1, 2);

  // the guard is off for the rest of the session
  await slowFrames(page);
  await expect(notice).toHaveCount(0);
  expect((await guardState(page)).qualityCap).toBeNull();
});

test('choosing a level clears the guard cap', async ({ page }) => {
  await openApp(page);
  await slowFrames(page);
  await expect(page.getByTestId('quality-guard-notice')).toBeVisible();
  expect((await guardState(page)).qualityCap).toBe(2);

  await openLighting(page);
  await page.getByTestId('quality').selectOption('4');
  await expect(page.getByTestId('quality-guard-notice')).toHaveCount(0);
  expect(await guardState(page)).toEqual({ quality: 4, qualityCap: null, guardOff: false });
  await expect(page.getByTestId('quality').locator('option:checked')).toHaveText('4');
  expect(await storedQuality(page)).toBe('4');
});

test('on a phone the notice shows over the 3D view and the sidebar shows the lowered level', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await page.goto('/');
  await expect(page.getByTestId('phone-shell')).toBeVisible();
  await waitBooted(page);

  await slowFrames(page);
  const notice = page.getByTestId('quality-guard-notice');
  await expect(notice).toBeVisible();
  const box = (await notice.boundingBox())!;
  const view = (await page.getByTestId('phone-view').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(view.x);
  expect(box.y).toBeGreaterThanOrEqual(view.y);
  expect(box.x + box.width).toBeLessThanOrEqual(view.x + view.width);
  // below the camera switch, not over it
  const cameras = (await page.getByTestId('camera-switch').boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(cameras.y + cameras.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  await page.getByTestId('phone-menu').click();
  await expect(page.getByTestId('phone-drawer')).toBeVisible();
  await expect(page.getByTestId('quality').locator('option:checked')).toHaveText(
    '3 (lowered to 2)',
  );
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('phone-drawer')).toBeHidden();

  await page.getByTestId('quality-guard-keep').click();
  await expect(notice).toHaveCount(0);
  expect(await guardState(page)).toEqual({ quality: 3, qualityCap: null, guardOff: true });
});

test('the device check stores level 1 on a software renderer on first load only', async ({
  page,
}) => {
  // the e2e build skips the check unless asked, so the other specs keep the default level 3
  await page.goto('/');
  await waitBooted(page);
  expect(await storedQuality(page)).toBeNull();
  expect((await guardState(page)).quality).toBe(3);

  await page.goto('/?devicecheck=1');
  await waitBooted(page);
  const check = await page.evaluate(() => window.__RP_TEST__.deviceCheck());
  // the suite runs Chromium on SwiftShader
  expect(check.signals.renderer).toMatch(/swiftshader/i);
  expect(check.level).toBe(1);
  expect(await storedQuality(page)).toBe('1');
  expect((await guardState(page)).quality).toBe(1);

  // a stored level is the user's: the check leaves it alone
  await page.evaluate(() => localStorage.setItem('rp.quality', '4'));
  await page.goto('/?devicecheck=1');
  await waitBooted(page);
  expect(await storedQuality(page)).toBe('4');
  expect((await guardState(page)).quality).toBe(4);
});
