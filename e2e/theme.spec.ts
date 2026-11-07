import { expect, test, type Page } from '@playwright/test';
import { openApp, reloadApp } from './helpers';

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

  await reloadApp(page);
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByTestId('theme-select')).toHaveValue('dark');

  // the inline script runs before the app: first evaluation after goto is already dark
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForFunction(() => !!document.documentElement.dataset.theme);
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
});

type FirstWrite = { value: string; readyState: string } | null;
declare global {
  interface Window {
    __firstTheme: FirstWrite;
  }
}

async function recordFirstThemeWrite(page: Page) {
  await page.addInitScript(() => {
    window.__firstTheme = null;
    new MutationObserver((records) => {
      for (const r of records) {
        if (window.__firstTheme || r.attributeName !== 'data-theme') continue;
        window.__firstTheme = {
          value: document.documentElement.dataset.theme ?? '',
          readyState: document.readyState,
        };
      }
    }).observe(document, {
      attributes: true,
      attributeFilter: ['data-theme'],
      subtree: true,
    });
  });
}

test('the first data-theme write is dark and happens before the document finishes loading', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openApp(page);
  await page.getByTestId('theme-select').selectOption('dark');
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');

  await recordFirstThemeWrite(page);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__firstTheme);
  const first = await page.evaluate(() => window.__firstTheme);
  expect(first).toEqual({ value: 'dark', readyState: 'loading' });
});

test('blocked storage with a dark system is dark at first paint', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
  });
  await recordFirstThemeWrite(page);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__firstTheme);
  expect(await page.evaluate(() => window.__firstTheme)).toEqual({
    value: 'dark',
    readyState: 'loading',
  });
  await expect(html(page)).toHaveAttribute('data-theme', 'dark');
});

test('a theme change in one page reaches another page of the same context', async ({ context }) => {
  const a = await context.newPage();
  await a.emulateMedia({ colorScheme: 'light' });
  await openApp(a);
  const b = await context.newPage();
  await b.emulateMedia({ colorScheme: 'light' });
  await openApp(b);
  await expect(html(b)).toHaveAttribute('data-theme', 'light');
  await a.getByTestId('theme-select').selectOption('dark');
  await expect(html(b)).toHaveAttribute('data-theme', 'dark');
  await expect(b.getByTestId('theme-select')).toHaveValue('dark');
  await b.getByTestId('theme-select').selectOption('light');
  await expect(html(a)).toHaveAttribute('data-theme', 'light');
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false, colorScheme: 'dark' });

  test('a dark system gets the dark background from the stylesheet alone', async ({ page }) => {
    await page.goto('/');
    const { body, bgVar } = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.backgroundColor = getComputedStyle(document.documentElement)
        .getPropertyValue('--bg')
        .trim();
      document.body.append(probe);
      const bgVar = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return { body: getComputedStyle(document.body).backgroundColor, bgVar };
    });
    expect(bgVar).toBe('rgb(20, 24, 29)'); // dark --bg, #14181d
    expect(body).toBe(bgVar);
  });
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
