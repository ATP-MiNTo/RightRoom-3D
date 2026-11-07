import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers';

const html = (page: Page) => page.locator('html');
const header = (page: Page) => page.locator('header').first();
const bg = (page: Page) => header(page).evaluate((el) => getComputedStyle(el).backgroundColor);

test('Dark changes the theme and survives a reload with no flash', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openApp(page);
  await expect(html(page)).toHaveAttribute('data-theme', 'light');
  const lightBg = await bg(page);
  await page.getByTestId('theme-select').selectOption('dark');
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  expect(await bg(page)).not.toBe(lightBg);

  await page.reload();
  await openApp(page);
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByTestId('theme-select')).toHaveValue('dark');

  // the inline script runs before the app: first evaluation after goto is already dark
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForFunction(() => !!document.documentElement.dataset.theme);
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
});

test('Auto follows the emulated system scheme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openApp(page);
  await page.getByTestId('theme-select').selectOption('auto');
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html(page)).toHaveAttribute('data-theme', 'light');
});

test('Light stays light under an emulated dark system', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openApp(page);
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  await page.getByTestId('theme-select').selectOption('light');
  await expect(html(page)).toHaveAttribute('data-theme', 'light');
});

test('theme variables resolve to the light and dark values', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openApp(page);
  const vars = () =>
    page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      return ['--guide', '--object-tint'].map((v) => cs.getPropertyValue(v).trim());
    });
  expect(await vars()).toEqual(['#d81b60', '#c89b5c']);
  await page.getByTestId('theme-select').selectOption('dark');
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  expect(await vars()).toEqual(['#ff5c9a', '#b8884a']);
});
