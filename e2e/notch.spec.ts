import { expect, test } from '@playwright/test';
import { clickAt, drawChain, openApp, project } from './helpers';

const START: [number, number] = [1000, 1000];

test('a notch drawn with typed room-side lengths measures exactly what was typed', async ({
  page,
}) => {
  await openApp(page);
  await page.evaluate(() => window.__RP_TEST__.setPlanScale(0.05));
  // 450 across, 350 down, a 60 x 103 notch cut into the right side, 235 down, 450 back.
  await drawChain(page, START, [
    { dir: 'right', cm: 450 },
    { dir: 'down', cm: 350 },
    { dir: 'left', cm: 60 },
    { dir: 'down', cm: 103 },
    { dir: 'right', cm: 60 },
    { dir: 'down', cm: 235 },
    { dir: 'left', cm: 450 },
  ]);
  // The left wall is clicked in, back onto the start.
  await clickAt(page, ...START);
  await expect.poll(async () => Object.keys((await project(page)).rooms).length).toBe(1);

  const walls = async () => Object.values((await project(page)).walls);
  await expect.poll(async () => (await walls()).length).toBe(8);
  // Every label on the plan is the room-side length the user typed, and the left wall is the rest.
  await expect
    .poll(async () => (await page.locator('[data-testid^="dim-"]').allTextContents()).sort())
    .toEqual(['450 cm', '350 cm', '60 cm', '103 cm', '60 cm', '235 cm', '450 cm', '688 cm'].sort());
  // The same lengths, wall by wall in drawing order, from the derived state.
  const inner = await page.evaluate(() => window.__RP_TEST__.getInnerLengths());
  expect((await walls()).map((w) => inner[w.id])).toEqual([
    4500, 3500, 600, 1030, 600, 2350, 4500, 6880,
  ]);

  // The lower right wall lines up with the upper one.
  const p = await project(page);
  const ws = await walls();
  const x = (i: number) => p.nodes[ws[i]!.startNodeId]!.pos.x;
  expect(x(5)).toBe(x(1));

  // Closing was one commit: one undo takes the closing wall away, and the room with it.
  await page.getByTestId('undo').click();
  await expect.poll(async () => Object.keys((await project(page)).walls).length).toBe(7);
  expect(Object.keys((await project(page)).rooms)).toHaveLength(0);
});

test('an L room typed with its true lengths closes with those exact lengths', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => window.__RP_TEST__.setPlanScale(0.05));
  await drawChain(page, START, [
    { dir: 'right', cm: 390 },
    { dir: 'down', cm: 190 },
    { dir: 'left', cm: 200 },
    { dir: 'down', cm: 200 },
    { dir: 'left', cm: 190 },
  ]);
  await clickAt(page, ...START);
  await expect.poll(async () => Object.keys((await project(page)).rooms).length).toBe(1);
  await expect
    .poll(async () => (await page.locator('[data-testid^="dim-"]').allTextContents()).sort())
    .toEqual(['190 cm', '190 cm', '200 cm', '200 cm', '390 cm', '390 cm']);
  const inner = await page.evaluate(() => window.__RP_TEST__.getInnerLengths());
  const ws = Object.values((await project(page)).walls);
  expect(ws.map((w) => inner[w.id])).toEqual([3900, 1900, 2000, 2000, 1900, 3900]);
});
