import { expect, test, type Page } from '@playwright/test';
import { clickAt, moveTo, openApp, project, reloadApp, tool } from './helpers';

const START: [number, number] = [1000, 1000];

/** Types each length (cm) towards its direction; in centre-line mode a wall is exactly that long. */
async function typeCentreChain(
  page: Page,
  steps: { dir: 'right' | 'down' | 'left' | 'up'; cm: number }[],
): Promise<void> {
  await tool(page, 'wall');
  await clickAt(page, ...START);
  let [x, y] = START;
  const input = page.getByTestId('wall-length-input');
  for (const s of steps) {
    const dx = s.dir === 'right' ? 1 : s.dir === 'left' ? -1 : 0;
    const dy = s.dir === 'down' ? 1 : s.dir === 'up' ? -1 : 0;
    await moveTo(page, x + dx * 600, y + dy * 600);
    await input.fill(String(s.cm));
    await input.press('Enter');
    x += dx * s.cm * 10;
    y += dy * s.cm * 10;
  }
}

const dimTexts = async (page: Page) =>
  (await page.locator('[data-testid^="dim-"]').allTextContents()).sort();

test('centre-line mode: a typed 440 cm wall is 440 cm from node to node, and the panel and labels agree', async ({
  page,
}) => {
  await openApp(page);
  await page.evaluate(() => window.__RP_TEST__.setPlanScale(0.05));
  await page.getByTestId('length-mode').selectOption('centre');
  expect(await page.evaluate(() => window.__RP_TEST__.getUi().lengthMode)).toBe('centre');

  await typeCentreChain(page, [
    { dir: 'right', cm: 440 },
    { dir: 'down', cm: 350 },
    { dir: 'left', cm: 440 },
    { dir: 'up', cm: 350 },
  ]);
  await expect.poll(async () => Object.keys((await project(page)).rooms).length).toBe(1);

  // Node to node, with no thickness added and nothing refitted.
  const p = await project(page);
  const nodes = Object.values(p.nodes).map((n) => n.pos);
  expect(nodes).toEqual([
    { x: 1000, y: 1000 },
    { x: 5400, y: 1000 },
    { x: 5400, y: 4500 },
    { x: 1000, y: 4500 },
  ]);
  const top = Object.values(p.walls)[0]!;
  const a = p.nodes[top.startNodeId]!.pos;
  const b = p.nodes[top.endNodeId]!.pos;
  expect(Math.hypot(b.x - a.x, b.y - a.y)).toBe(4400);

  // The plan labels centre-line lengths; the room face mode shows the lengths inside.
  await expect.poll(() => dimTexts(page)).toEqual(['350 cm', '350 cm', '440 cm', '440 cm']);
  await page.getByTestId('length-mode').selectOption('inner');
  await expect.poll(() => dimTexts(page)).toEqual(['340 cm', '340 cm', '430 cm', '430 cm']);
  await page.getByTestId('length-mode').selectOption('centre');

  // The wall panel shows the centre line and takes a new one.
  await tool(page, 'select');
  await clickAt(page, 3200, 1000);
  const field = page.getByTestId('wall-length-0');
  await expect(page.getByLabel('Length (centre line)')).toHaveValue('440');
  await field.fill('450');
  await field.press('Enter');
  await expect
    .poll(async () => {
      const q = await project(page);
      const w = Object.values(q.walls)[0]!;
      return q.nodes[w.endNodeId]!.pos.x - q.nodes[w.startNodeId]!.pos.x;
    })
    .toBe(4500);

  // The choice is kept per device.
  await reloadApp(page);
  expect(await page.evaluate(() => window.__RP_TEST__.getUi().lengthMode)).toBe('centre');
  await expect(page.getByTestId('length-mode')).toHaveValue('centre');
});
