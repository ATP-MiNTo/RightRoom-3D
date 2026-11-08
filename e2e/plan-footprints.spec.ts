import { expect, test } from '@playwright/test';
import { clickAt, drawStandardRoom, openApp, project, tool } from './helpers';

test('the plan draws a cylinder as a circle and an L-shape as its L', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);

  await page.getByTestId('add-cylinder').click();
  await expect.poll(async () => Object.keys((await project(page)).objects).length).toBe(1);
  const cyl = Object.values((await project(page)).objects)[0]!;
  const body = page.getByTestId(`object-${cyl.id}`);
  await expect(body.locator('circle.object')).toHaveCount(1);
  await expect(body.locator('circle.object')).toHaveAttribute('r', '300');
  await expect(body.locator('rect.object')).toHaveCount(0);

  // a click inside the circle selects the object; the corner of its bounding square does not
  await tool(page, 'select');
  await clickAt(page, 4000, 4000);
  await clickAt(page, cyl.position.x, cyl.position.z);
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          (window.__RP_TEST__.getUi() as unknown as { selection: { ids: string[] } }).selection.ids,
      ),
    )
    .toEqual([cyl.id]);
  // the miss falls through to the room underneath, which a click now selects
  await clickAt(page, cyl.position.x + 290, cyl.position.z + 290);
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          (window.__RP_TEST__.getUi() as unknown as { selection: { kind: string } }).selection.kind,
      ),
    )
    .toBe('room');

  await page.getByTestId('add-lshape').click();
  await expect.poll(async () => Object.keys((await project(page)).objects).length).toBe(2);
  const l = Object.values((await project(page)).objects).find((o) => o.id !== cyl.id)!;
  const poly = page.getByTestId(`object-${l.id}`).locator('polygon.object');
  await expect(poly).toHaveCount(1);
  const points = (await poly.getAttribute('points'))!.trim().split(/\s+/);
  expect(points).toHaveLength(6);
});
