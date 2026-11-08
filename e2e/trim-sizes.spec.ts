import { expect, test } from '@playwright/test';
import { clickAt, drawStandardRoom, openApp, project, tool } from './helpers';

test('skirting and crown sizes are edited per face and undo in one step', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await tool(page, 'select');
  await clickAt(page, 3000, 1000);
  await expect(page.getByTestId('wall-panel')).toBeVisible();
  const wall = async () => {
    const walls = Object.values((await project(page)).walls);
    return walls.find((w) => w.faces.left.skirting?.height === 120 || w.faces.right.crown) ?? null;
  };

  // skirting is on by default on both faces; size it
  await expect(page.getByTestId('trim-left-skirting-height')).toHaveValue('8');
  await page.getByTestId('trim-left-skirting-height').fill('12');
  await page.getByTestId('trim-left-skirting-height').press('Enter');
  await page.getByTestId('trim-left-skirting-depth').fill('3');
  await page.getByTestId('trim-left-skirting-depth').press('Enter');
  expect((await wall())!.faces.left.skirting).toEqual({ height: 120, depth: 30 });

  // crown has no size fields until it is switched on, then starts at its default
  await expect(page.getByTestId('trim-right-crown-height')).toHaveCount(0);
  await page.getByTestId('crown-right').check();
  await expect(page.getByTestId('trim-right-crown-height')).toHaveValue('6');
  await page.getByTestId('trim-right-crown-height').fill('15');
  await page.getByTestId('trim-right-crown-height').press('Enter');
  await page.getByTestId('trim-right-crown-depth').fill('4');
  await page.getByTestId('trim-right-crown-depth').press('Enter');
  expect((await wall())!.faces.right.crown).toEqual({ height: 150, depth: 40 });

  // a value out of range is refused and nothing changes
  await page.getByTestId('trim-left-skirting-height').fill('50');
  await page.getByTestId('trim-left-skirting-height').press('Enter');
  await expect(page.getByTestId('message')).toContainText('skirting height must be from');
  expect((await wall())!.faces.left.skirting).toEqual({ height: 120, depth: 30 });

  // one undo takes back one edit
  await page.getByTestId('undo').click();
  expect((await wall())!.faces.right.crown).toEqual({ height: 150, depth: 20 });
});
