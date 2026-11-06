import { expect, test } from '@playwright/test';
import { drawStandardRoom, openApp, project, waitSaved } from './helpers';

test('the drawing and its undo history survive reloads', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await waitSaved(page);

  await page.reload();
  await expect(page.getByTestId('plan')).toBeVisible();
  await expect.poll(async () => Object.keys((await project(page)).walls).length).toBe(4);
  expect(Object.keys((await project(page)).rooms)).toHaveLength(1);

  // Undo the closing wall: the room opens up again
  await page.keyboard.press('Control+z');
  await expect.poll(async () => Object.keys((await project(page)).walls).length).toBe(3);
  expect(Object.keys((await project(page)).rooms)).toHaveLength(0);
  await waitSaved(page);

  await page.reload();
  await expect.poll(async () => Object.keys((await project(page)).walls).length).toBe(3);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(async () => Object.keys((await project(page)).walls).length).toBe(4);
  expect(Object.keys((await project(page)).rooms)).toHaveLength(1);
});
