import { expect, test } from '@playwright/test';
import { drawStandardRoom, openApp, project } from './helpers';

test('widening the cabinet from 80 to 120 cm keeps its legs 5 cm wide at the corners', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await page.getByTestId('add-cabinet').click();
  await expect(page.getByTestId('object-w')).toHaveValue('80');

  await page.getByTestId('object-w').fill('120');
  await page.getByTestId('object-w').press('Enter');
  await expect(page.getByTestId('object-w')).toHaveValue('120');
  await expect(page.getByTestId('object-d')).toHaveValue('60');

  const p = await project(page);
  const byName = (name: string) => Object.values(p.parts).find((x) => x.name === name)!;
  for (const name of ['Leg front-left', 'Leg front-right', 'Leg back-left', 'Leg back-right']) {
    const leg = byName(name);
    expect(leg.shape.size!.x).toBe(50);
    await expect(page.getByTestId(`part-size-${name}`)).toHaveText('5 cm × 5 cm × 10 cm');
  }
  // left legs on the min edge (-600), right legs on the max edge (+600)
  expect(byName('Leg front-left').position.x - 25).toBe(-600);
  expect(byName('Leg back-left').position.x - 25).toBe(-600);
  expect(byName('Leg front-right').position.x + 25).toBe(600);
  expect(byName('Leg back-right').position.x + 25).toBe(600);

  // carcass and top stretch; the doors share the new width and keep their gap
  expect(byName('Top').shape.size!.x).toBe(1200);
  expect(byName('Carcass').shape.size!.x).toBe(1200);
  const left = byName('Door left');
  const right = byName('Door right');
  expect(left.shape.size!.x).toBe(right.shape.size!.x);
  expect(
    right.position.x - right.shape.size!.x / 2 - (left.position.x + left.shape.size!.x / 2),
  ).toBe(4);
});

test('resizing can be undone in one step', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await page.getByTestId('add-cabinet').click();
  await page.getByTestId('object-w').fill('120');
  await page.getByTestId('object-w').press('Enter');
  await expect(page.getByTestId('object-w')).toHaveValue('120');
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('object-w')).toHaveValue('80');
});
