import { expect, test, type Page } from '@playwright/test';
import {
  clickAt,
  drawStandardRoom,
  moveTo,
  openApp,
  pickOpening,
  project,
  screenOf,
  tool,
} from './helpers';

/** The cursor of the element under the pointer at a plan point. */
async function cursorAt(page: Page, x: number, y: number): Promise<string> {
  await moveTo(page, x, y);
  const p = await screenOf(page, x, y);
  return page.evaluate(([cx, cy]) => getComputedStyle(document.elementFromPoint(cx, cy)!).cursor, [
    p.x,
    p.y,
  ] as const);
}

test('the move cursor shows over objects in Select mode only', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);

  await tool(page, 'column');
  await clickAt(page, 2500, 2500);
  await tool(page, 'beam');
  await clickAt(page, 4000, 3500);
  await expect.poll(async () => Object.keys((await project(page)).objects).length).toBe(2);
  const [column, beam] = Object.values((await project(page)).objects);
  const at = (o: NonNullable<typeof column>) => [o.position.x, o.position.z] as const;
  // object positions are on the plan as (x, z)
  const spots = [at(column!), at(beam!)] as const;

  for (const name of ['column', 'beam', 'wall', 'opening', 'measure', 'ceiling']) {
    if (name === 'opening') await pickOpening(page, 'swingDoor');
    else await tool(page, name);
    for (const [x, y] of spots) expect(await cursorAt(page, x, y)).toBe('crosshair');
    // walls too
    expect(await cursorAt(page, 3000, 1000)).toBe('crosshair');
  }

  await tool(page, 'select');
  for (const [x, y] of spots) expect(await cursorAt(page, x, y)).toBe('move');
  expect(await cursorAt(page, 3000, 1000)).toBe('pointer');
});
