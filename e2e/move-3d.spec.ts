import { expect, test, type Page } from '@playwright/test';
import { drawStandardRoom, openApp, project, tool, pickObject } from './helpers';

const cursor = async (page: Page) =>
  (await page.evaluate(() => window.__RP_TEST__.getHistory())).cursor;
const armed = (page: Page) => page.evaluate(() => window.__RP_TEST__.getUi().armedObject);

test('an object is armed by a double-click in 3D and moved by dragging, in height with Shift', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  // the sun controls would cover part of the 3D view; fold them into the toolbar
  await page.getByTestId('sky-fold').click();
  await tool(page, 'select');
  await pickObject(page, 'cabinet');
  await expect(page.getByTestId('object-panel')).toBeVisible();
  const [object] = Object.values((await project(page)).objects);
  const id = object!.id;
  const at = async () => {
    await expect
      .poll(() => page.evaluate((i) => window.__RP_TEST__.objectClientPoint(i), id))
      .not.toBeNull();
    return (await page.evaluate((i) => window.__RP_TEST__.objectClientPoint(i), id))!;
  };
  const position = async () => (await project(page)).objects[id]!.position;
  const start = await position();

  // not armed yet: a press and drag orbits the camera and moves nothing
  const p0 = await at();
  await page.mouse.move(p0.x, p0.y);
  await page.mouse.down();
  await page.mouse.move(p0.x + 30, p0.y, { steps: 4 });
  await page.mouse.up();
  expect(await position()).toEqual(start);

  // double-click arms it and shows the hint
  const p1 = await at();
  await page.mouse.dblclick(p1.x, p1.y);
  await expect.poll(() => armed(page)).toBe(id);
  await expect(page.getByTestId('move3d-hint')).toHaveText(
    'Drag to move, Shift-drag for height, Esc to stop',
  );

  // drag on the floor: the position changes, in one history entry
  const before = await cursor(page);
  const p2 = await at();
  await page.mouse.move(p2.x, p2.y);
  await page.mouse.down();
  await page.mouse.move(p2.x + 80, p2.y, { steps: 8 });
  await page.mouse.up();
  const moved = await position();
  expect(moved.x).toBeGreaterThan(start.x + 100);
  expect(moved.y).toBe(0);
  expect(await cursor(page)).toBe(before + 1);
  expect(await armed(page)).toBe(id);

  // Shift-drag upwards raises it and leaves x and z alone
  const p3 = await at();
  await page.keyboard.down('Shift');
  await page.mouse.move(p3.x, p3.y);
  await page.mouse.down();
  await page.mouse.move(p3.x, p3.y - 60, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  const raised = await position();
  expect(raised.y).toBeGreaterThan(100);
  expect(raised.x).toBe(moved.x);
  expect(raised.z).toBe(moved.z);
  expect(await cursor(page)).toBe(before + 2);

  // Escape during a drag changes nothing; a second Escape disarms
  const p4 = await at();
  await page.mouse.move(p4.x, p4.y);
  await page.mouse.down();
  await page.mouse.move(p4.x - 80, p4.y, { steps: 8 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await position()).toEqual(raised);
  expect(await cursor(page)).toBe(before + 2);
  expect(await armed(page)).toBe(id);
  await page.keyboard.press('Escape');
  await expect.poll(() => armed(page)).toBeNull();
  await expect(page.getByTestId('move3d-hint')).toHaveCount(0);
  expect(await position()).toEqual(raised);
});
