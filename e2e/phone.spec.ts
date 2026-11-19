import { expect, test, type Page } from '@playwright/test';
import { openApp, project } from './helpers';

const PHONE = { width: 390, height: 844 };

async function openPhone(page: Page) {
  await page.setViewportSize(PHONE);
  await page.goto('/');
  await expect(page.getByTestId('phone-shell')).toBeVisible();
  await page.waitForFunction(() => !!window.__RP_TEST__ && window.__RP_TEST__.bootstrapped());
  await expect(page.getByTestId('viewport3d').locator('canvas')).toBeVisible();
}

/** Opens the phone sidebar; it holds the Environment light, the theme and L.Quality. */
async function openSidebar(page: Page) {
  await page.getByTestId('phone-menu').click();
  await expect(page.getByTestId('phone-drawer')).toBeVisible();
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
  await expect(page.getByTestId('phone-menu')).toBeVisible();
  for (const id of ['theme-select', 'quality', 'env-light', 'phone-drawer', 'sky-fold'])
    await expect(page.getByTestId(id)).toHaveCount(0);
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
  await openSidebar(page);
  await page.getByTestId('env-light').check();
  await page.getByTestId('phone-drawer-close').click();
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
  await openSidebar(page);
  await page.getByTestId('theme-dark').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.keyboard.press('w');
  await expect(page.getByTestId('phone-shell')).toBeVisible();
});

test('the sidebar holds L.Quality and closes with Escape, a tap outside and its button', async ({
  page,
}) => {
  await openPhone(page);
  await openSidebar(page);
  const drawer = page.getByTestId('phone-drawer');
  await expect(drawer.getByText('L.Quality')).toBeVisible();
  // the drawer slides in; measure it once it has stopped
  await expect.poll(async () => (await drawer.boundingBox())!.x).toBeGreaterThanOrEqual(0);
  const box = (await drawer.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
  expect(await noHorizontalScroll(page)).toBe(true);
  await page.getByTestId('quality').selectOption('2');
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(page.getByTestId('phone-menu')).toBeFocused();

  await openSidebar(page);
  await page.mouse.click(PHONE.width - 10, PHONE.height / 2);
  await expect(drawer).toHaveCount(0);
  await openSidebar(page);
  await page.getByTestId('phone-drawer-close').click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByTestId('phone-menu')).toHaveAttribute('aria-expanded', 'false');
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

test.describe('site from the device position', () => {
  test.describe('allowed', () => {
    test.use({ permissions: ['geolocation'], geolocation: { latitude: 35.7, longitude: 139.7 } });

    test('the first sidebar open picks the nearest preset site and shows it', async ({ page }) => {
      await openPhone(page);
      await openSidebar(page);
      await expect(page.getByTestId('site-summary')).toHaveText('Site: Tokyo');
      const site = (await project(page)).site;
      expect([site.lat, site.lng]).toEqual([35.6762, 139.6503]);
      // the device position itself is never stored
      expect(JSON.stringify(await project(page))).not.toContain('35.7');
    });
  });

  test.describe('denied', () => {
    test.use({ permissions: [] });

    test('keeps the site when the position is not available', async ({ page }) => {
      await openPhone(page);
      await openSidebar(page);
      await expect(page.getByTestId('site-summary')).toHaveText('Site: Bangkok');
      expect((await project(page)).site.lat).toBe(13.7563);
    });
  });
});
