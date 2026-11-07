import { expect, test, type Page } from '@playwright/test';
import { drawChain, openApp, project } from './helpers';

const history = (page: Page) => page.evaluate(() => window.__RP_TEST__.getHistory());

test('the history menu jumps back to an older entry and forward again', async ({ page }) => {
  await openApp(page);
  await drawChain(
    page,
    [1000, 1000],
    [
      { dir: 'right', cm: 400 },
      { dir: 'down', cm: 350 },
      { dir: 'left', cm: 400 },
    ],
  );
  await expect.poll(async () => (await history(page)).cursor).toBe(3);
  expect(Object.keys((await project(page)).walls)).toHaveLength(3);

  await page.getByTestId('history-menu').hover();
  const rows = page.locator('[data-testid^="history-row-"]');
  await expect(rows).toHaveCount(4);
  await expect(page.getByTestId('history-row-3')).toHaveAttribute('aria-current', 'step');

  await page.getByTestId('history-row-1').click();
  await expect.poll(async () => history(page)).toEqual({ cursor: 1, lastSeq: 3 });
  expect(Object.keys((await project(page)).walls)).toHaveLength(1);
  await expect(page.getByTestId('history-panel')).toBeHidden();
  await expect(page.getByTestId('redo')).toBeEnabled();

  await page.getByTestId('history-menu').hover();
  await expect(page.getByTestId('history-row-1')).toHaveAttribute('aria-current', 'step');
  await page.getByTestId('history-row-3').click();
  await expect.poll(async () => history(page)).toEqual({ cursor: 3, lastSeq: 3 });
  expect(Object.keys((await project(page)).walls)).toHaveLength(3);
});
