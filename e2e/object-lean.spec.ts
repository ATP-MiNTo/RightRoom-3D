import { expect, test } from '@playwright/test';
import { drawStandardRoom, openApp, project } from './helpers';

test('the rendered box follows tilt, pivot and elevation, and rests on the floor', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await page.getByTestId('add-cabinet').click();
  await expect(page.getByTestId('object-panel')).toBeVisible();
  const [object] = Object.values(await project(page).then((p) => p.objects));
  const box = () =>
    page.evaluate((id) => {
      const b = window.__RP_TEST__.objectBox(id);
      return b
        ? {
            x: b.max.x - b.min.x,
            y: b.max.y - b.min.y,
            z: b.max.z - b.min.z,
            bottom: b.min.y,
          }
        : null;
    }, object!.id);

  await expect.poll(box).toMatchObject({ x: expect.closeTo(800, 1), y: expect.closeTo(720, 1) });

  // a 45 degree tilt about x turns height into depth: 720 and 600 give (720 + 600) / sqrt 2
  await page.getByTestId('object-tilt').fill('45');
  await page.getByTestId('object-tilt').press('Enter');
  await expect.poll(box).toMatchObject({
    x: expect.closeTo(800, 1),
    y: expect.closeTo((720 + 600) * Math.SQRT1_2, 0),
    z: expect.closeTo((720 + 600) * Math.SQRT1_2, 0),
  });
  await expect(page.getByTestId('object-below-floor')).toBeVisible();
  expect((await box())!.bottom).toBeLessThan(-100);

  // rest on floor lifts it in one commit, so its lowest point is at 0
  const before = (await page.evaluate(() => window.__RP_TEST__.getHistory())).cursor;
  await page.getByTestId('rest-on-floor').click();
  await expect(page.getByTestId('object-below-floor')).toHaveCount(0);
  await expect.poll(async () => (await box())!.bottom).toBeCloseTo(0, 0);
  expect((await page.evaluate(() => window.__RP_TEST__.getHistory())).cursor).toBe(before + 1);

  // the pivot leans it sideways: the width follows
  await page.getByTestId('object-tilt').fill('0');
  await page.getByTestId('object-tilt').press('Enter');
  await page.getByTestId('object-pivot').fill('90');
  await page.getByTestId('object-pivot').press('Enter');
  await expect.poll(box).toMatchObject({ x: expect.closeTo(720, 1), y: expect.closeTo(800, 1) });

  await page.getByTestId('object-pivot').fill('0');
  await page.getByTestId('object-pivot').press('Enter');
  await page.getByTestId('object-elevation').fill('30');
  await page.getByTestId('object-elevation').press('Enter');
  await expect.poll(async () => (await box())!.bottom).toBeCloseTo(300, 0);
  expect((await project(page)).objects[object!.id]!.position.y).toBe(300);
});
