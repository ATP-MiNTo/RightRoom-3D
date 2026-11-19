import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers';

const PHONE = { width: 390, height: 844 };

async function openPhone(page: Page) {
  await page.setViewportSize(PHONE);
  await page.goto('/');
  await expect(page.getByTestId('phone-shell')).toBeVisible();
  await page.waitForFunction(() => !!window.__RP_TEST__ && window.__RP_TEST__.bootstrapped());
  await expect(page.getByTestId('viewport3d').locator('canvas')).toBeVisible();
}

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('a phone gets a view-only 3D view that fits the screen', async ({ page }) => {
  await openPhone(page);
  expect(await noHorizontalScroll(page)).toBe(true);

  const view = (await page.getByTestId('viewport3d').boundingBox())!;
  expect(view.height).toBeGreaterThanOrEqual(300);
  expect(view.width).toBeGreaterThanOrEqual(PHONE.width - 2);

  const sky = (await page.getByTestId('sky-controls').boundingBox())!;
  await expect(page.getByTestId('sky-controls')).toBeVisible();
  expect(sky.x).toBeGreaterThanOrEqual(0);
  expect(sky.x + sky.width).toBeLessThanOrEqual(PHONE.width);
  expect(sky.y + sky.height).toBeLessThanOrEqual(PHONE.height);

  await expect(page.getByTestId('phone-name')).toBeVisible();
  await expect(page.getByTestId('theme-select')).toBeVisible();
  await expect(page.getByTestId('quality')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText(
    'View only on phones. Open on a larger screen to edit.',
  );

  // nothing to edit with
  for (const id of [
    'tool-select',
    'tool-wall',
    'open-projects',
    'plan',
    'panel',
    'lighting-menu',
  ]) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
  await expect(page.getByRole('toolbar')).toHaveCount(0);
  await expect(page.getByText(/at least 1024 px/)).toBeHidden();
});

test('the time slider moves the sun on a phone', async ({ page }) => {
  await openPhone(page);
  const lighting = () => page.evaluate(() => window.__RP_TEST__.lighting());
  // the sky controls are idle until the environment light is on
  await expect(page.getByTestId('time-of-day')).toBeDisabled();
  await page.getByTestId('env-light').check();
  await expect(page.getByTestId('time-of-day')).toBeEnabled();
  await page.getByTestId('sky-date').fill('2026-03-03');
  await page.getByTestId('time-of-day').fill('720');
  await expect.poll(async () => (await lighting()).sunElevation ?? -90).toBeGreaterThan(40);
  await page.getByTestId('time-of-day').fill('60');
  await expect.poll(async () => (await lighting()).sunElevation ?? 90).toBeLessThan(0);
  expect(await noHorizontalScroll(page)).toBe(true);
});

test('keys do nothing on a phone, and the theme switch works', async ({ page }) => {
  await openPhone(page);
  await page.getByTestId('theme-dark').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.keyboard.press('w');
  await expect(page.getByTestId('phone-shell')).toBeVisible();
});

test('crossing the breakpoint swaps between the phone and the desktop shell', async ({ page }) => {
  await openPhone(page);
  await page.setViewportSize({ width: 1400, height: 900 });
  await expect(page.getByTestId('phone-shell')).toHaveCount(0);
  await expect(page.getByTestId('tool-wall')).toBeVisible();
  await expect(page.getByTestId('plan')).toBeVisible();
  await expect(page.getByTestId('viewport3d').locator('canvas')).toBeVisible();
  await page.waitForFunction(() => window.__RP_TEST__.ready());

  await page.setViewportSize(PHONE);
  await expect(page.getByTestId('phone-shell')).toBeVisible();
  const view = (await page.getByTestId('viewport3d').boundingBox())!;
  expect(view.height).toBeGreaterThanOrEqual(300);
  await expect(page.getByTestId('tool-wall')).toHaveCount(0);
});

test('the desktop shell is unchanged at 1100 px', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 640 });
  await openApp(page);
  await expect(page.getByTestId('phone-shell')).toHaveCount(0);
  await expect(page.getByTestId('lighting-menu')).toBeVisible();
});
