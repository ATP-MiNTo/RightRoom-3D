import { expect, test, type Page } from '@playwright/test';

// Runs in the `offline` project against the normal production build (apps/web/dist-pwa on port
// 4174): a real service worker and no test hooks, so everything here goes through the UI and
// plain browser APIs. See docs/features/offline-install.md.

const walls = (page: Page) => page.getByTestId('plan').locator('[data-kind="wall"]');

/** Waits until the plan, a saved project and the lazy 3D view are there. */
async function waitBooted(page: Page) {
  await expect(page.getByTestId('plan')).toBeVisible();
  await expect(page.getByTestId('save-status')).toHaveText('Saved');
  await expect(page.getByTestId('viewport3d').locator('canvas')).toBeVisible();
}

/** Draws two walls with the wall tool and typed lengths, in screen space (no test hooks). */
async function drawTwoWalls(page: Page) {
  const box = (await page.getByTestId('plan').boundingBox())!;
  const x = box.x + box.width * 0.3;
  const y = box.y + box.height * 0.3;
  await page.getByTestId('tool-wall').click();
  await page.mouse.click(x, y);
  const input = page.getByTestId('wall-length-input');
  await page.mouse.move(x + 150, y);
  await input.fill('300');
  await input.press('Enter');
  await page.mouse.move(x + 150, y + 150);
  await input.fill('250');
  await input.press('Enter');
  await page.keyboard.press('Escape');
}

/** The wall count of every stored project, read straight from IndexedDB. */
const storedWallCounts = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number[]>((resolve, reject) => {
        const open = indexedDB.open('room-planner');
        open.onerror = () => reject(new Error(open.error?.message));
        open.onsuccess = () => {
          const req = open.result.transaction('projects').objectStore('projects').getAll();
          req.onsuccess = () => {
            open.result.close();
            resolve(
              (req.result as { doc: { walls: object } }[]).map(
                (r) => Object.keys(r.doc.walls).length,
              ),
            );
          };
          req.onerror = () => reject(new Error(req.error?.message));
        };
      }),
  );

test('the installed app boots offline and keeps a project drawn before', async ({
  page,
  context,
}) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await waitBooted(page);
  // the normal build never ships the e2e hooks
  expect(await page.evaluate(() => '__RP_TEST__' in window)).toBe(false);

  // the first install caches the whole build, says so once, and takes control of the page
  await expect(page.getByTestId('offline-ready')).toHaveText('App ready for offline use.', {
    timeout: 30_000,
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await drawTwoWalls(page);
  await expect(walls(page)).toHaveCount(2);
  await expect(page.getByTestId('save-status')).toHaveText('Saved');
  await expect.poll(() => storedWallCounts(page)).toContain(2);

  await context.setOffline(true);
  await page.reload();
  // the 3D view is a lazy chunk, so its canvas shows that lazy chunks come from the cache too
  await waitBooted(page);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await expect(walls(page)).toHaveCount(2);
  // no update is waiting and the install message is not shown again by a cached load
  await expect(page.getByTestId('update-notice')).toHaveCount(0);
  await expect(page.getByTestId('offline-ready')).toHaveCount(0);
});
