import { expect, test, type Page } from '@playwright/test';
import { drawChain, drawStandardRoom, openApp, project, reloadApp, waitSaved } from './helpers';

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

test('the newest history row shows the wall, the field, the values and the time', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await page.getByTestId('tool-select').click();
  const wallId = Object.keys((await project(page)).walls)[0]!;
  await page.getByTestId(`wall-${wallId}`).click({ force: true });
  const field = page.getByTestId('wall-length-0');
  await field.fill('410');
  await field.press('Enter');
  await expect.poll(async () => (await history(page)).cursor).toBe(5);

  const newest = page.getByTestId('history-row-5');
  await page.getByTestId('history-menu').hover();
  await expect(newest).toHaveText(/^Wall \(.+\) · Length \(400 cm → 410 cm\)\d{2}[:.]\d{2}/);
  await expect(newest.locator('time')).toHaveText(/^\d{2}[:.]\d{2}$/);
  await expect(page.getByTestId('history-day').first()).toHaveText('Today');
  await expect(page.getByTestId('history-row-0')).toHaveText('Start');

  await waitSaved(page);
  await reloadApp(page);
  await page.getByTestId('history-menu').hover();
  await expect(page.getByTestId('history-row-5')).toHaveText(/ · Length \(400 cm → 410 cm\)/);
});
