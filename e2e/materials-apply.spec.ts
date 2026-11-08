import { expect, test, type Page } from '@playwright/test';
import { clickAt, drawStandardRoom, openApp, project, reloadApp, tool } from './helpers';

const groups = (page: Page) => page.evaluate(() => window.__RP_TEST__.materialGroups());

test('a colour material applied to a floor, a wall face, the ceiling, an object and a part survives a reload', async ({
  page,
}) => {
  await openApp(page);

  // a colour material from the library dialog
  await page.getByTestId('open-materials').click();
  const dialog = page.getByTestId('materials-dialog');
  await dialog.getByTestId('new-material-name').fill('Sage paint');
  await dialog.getByTestId('new-material-hex').fill('#8a9a5b');
  await dialog.getByTestId('add-material').click();
  await expect(dialog.getByTestId('material-row')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();

  await drawStandardRoom(page);
  await tool(page, 'select');

  // nothing is painted yet: one default group per surface
  await expect.poll(async () => (await groups(page)).map((g) => g.key)).not.toContain('sage');
  const before = await groups(page);
  expect(before.every((g) => g.key === 'none')).toBe(true);

  // the floor, from the room panel
  await clickAt(page, 3000, 2000);
  await expect(page.getByTestId('room-panel')).toBeVisible();
  await page.getByTestId('floor-material').selectOption({ label: 'Sage paint' });
  const library = await page.getByTestId('floor-material').locator('option').allTextContents();
  expect(library).toEqual(['None / default', 'Sage paint']);

  // one wall face (the top wall's inner face), from the wall panel
  await clickAt(page, 3000, 1000);
  await expect(page.getByTestId('wall-panel')).toBeVisible();
  await expect(page.getByTestId('face-material-left')).toBeDisabled();
  await page.getByTestId('face-material-right').selectOption({ label: 'Sage paint' });

  // the ceiling section, from the ceiling panel
  const ceilingId = Object.keys((await project(page)).ceilings)[0]!;
  await page.evaluate((id) => window.__RP_TEST__.getUi().select('ceiling', [id]), ceilingId);
  await page.getByTestId('ceiling-material').selectOption({ label: 'Sage paint' });

  // a whole object, then one of its parts
  await page.getByTestId('add-cabinet').click();
  await expect(page.getByTestId('object-panel')).toBeVisible();
  await page.getByTestId('object-material').selectOption({ label: 'Sage paint' });
  await page.getByTestId('part-row-Top').click();
  await expect(page.getByTestId('part-material')).toHaveValue(/.+/);
  await page.getByTestId('part-material').selectOption({ label: 'None / default' });

  const p = await project(page);
  const matId = Object.values(p.variants)[0]!.floorMaterialId!;
  expect(matId).toBeTruthy();
  const variant = Object.values(p.variants)[0]!;
  expect(Object.values(variant.faceMaterials)).toEqual([matId]);
  expect(Object.keys(variant.faceMaterials)[0]).toMatch(/:right$/);
  expect(Object.values(p.ceilings)[0]!.materialId).toBe(matId);
  const parts = Object.values(p.parts);
  expect(parts.filter((x) => x.materialId === matId)).toHaveLength(parts.length - 1);
  expect(parts.find((x) => x.name === 'Top')!.materialId).toBeUndefined();

  // 3D: draw calls follow materials, not faces. The wall has an unpainted and a painted group,
  // and the floor and ceiling are one painted group each.
  await expect
    .poll(async () => (await groups(page)).map((g) => `${g.surface}:${g.key}`).sort())
    .toEqual([`ceiling:${matId}`, `floor:${matId}`, 'wall:none', `wall:${matId}`].sort());
  for (const g of await groups(page)) {
    expect(g.color).toBe(g.key === 'none' ? '#e8e2d6' : '#8a9a5b');
  }
  const objectId = Object.keys(p.objects)[0]!;
  const colours = await page.evaluate((id) => window.__RP_TEST__.objectColors(id), objectId);
  expect(colours!.filter((c) => c.color === '#8a9a5b')).toHaveLength(parts.length - 1);
  expect(colours!.filter((c) => c.color === '#b9a58a')).toHaveLength(1);

  await page.evaluate(() => window.__RP_TEST__.flushSave());
  await reloadApp(page);

  const again = await project(page);
  const v = Object.values(again.variants)[0]!;
  expect(v.floorMaterialId).toBe(matId);
  expect(Object.values(v.faceMaterials)).toEqual([matId]);
  expect(Object.values(again.ceilings)[0]!.materialId).toBe(matId);
  expect(Object.values(again.parts).filter((x) => x.materialId === matId)).toHaveLength(
    parts.length - 1,
  );
  await expect
    .poll(async () => (await groups(page)).map((g) => `${g.surface}:${g.key}`).sort())
    .toEqual([`ceiling:${matId}`, `floor:${matId}`, 'wall:none', `wall:${matId}`].sort());
});

test('editing the colour of an applied material repaints without rebuilding geometry', async ({
  page,
}) => {
  await openApp(page);
  await page.getByTestId('open-materials').click();
  const dialog = page.getByTestId('materials-dialog');
  await dialog.getByTestId('new-material-name').fill('Sage paint');
  await dialog.getByTestId('new-material-hex').fill('#8a9a5b');
  await dialog.getByTestId('add-material').click();
  await expect(dialog.getByTestId('material-row')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Close' }).click();

  await drawStandardRoom(page);
  await tool(page, 'select');
  await clickAt(page, 3000, 2000);
  await page.getByTestId('floor-material').selectOption({ label: 'Sage paint' });
  await expect
    .poll(async () => (await groups(page)).find((g) => g.surface === 'floor')?.color)
    .toBe('#8a9a5b');
  const version = await page.evaluate(() => window.__RP_TEST__.sceneVersion);

  // the "Manage materials" link opens the dialog again; edit the colour there
  await page.getByTestId('floor-material-manage').click();
  const hex = page.getByTestId('materials-dialog').getByLabel('Colour hex', { exact: true });
  await hex.fill('#c04040');
  await hex.blur();
  await expect
    .poll(async () => (await groups(page)).find((g) => g.surface === 'floor')?.color)
    .toBe('#c04040');
  expect(await page.evaluate(() => window.__RP_TEST__.sceneVersion)).toBe(version);
});

test('applying a material is undoable and a deleted material falls back to the default colour', async ({
  page,
}) => {
  await openApp(page);
  await page.getByTestId('open-materials').click();
  const dialog = page.getByTestId('materials-dialog');
  await dialog.getByTestId('new-material-name').fill('Brick');
  await dialog.getByTestId('new-material-hex').fill('#a04030');
  await dialog.getByTestId('add-material').click();
  await expect(dialog.getByTestId('material-row')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Close' }).click();

  await drawStandardRoom(page);
  await tool(page, 'select');
  await clickAt(page, 3000, 2000);
  await page.getByTestId('room-walls-material').selectOption({ label: 'Brick' });
  const painted = async () =>
    Object.values(Object.values((await project(page)).variants)[0]!.faceMaterials).length;
  expect(await painted()).toBe(4);
  await expect
    .poll(async () => (await groups(page)).filter((g) => g.surface === 'wall').length)
    .toBe(2);

  // delete the material from the library: the faces keep the id and draw in the default colour
  page.once('dialog', (d) => void d.accept());
  await page.getByTestId('open-materials').click();
  await page
    .getByTestId('materials-dialog')
    .getByRole('button', { name: /Delete/ })
    .click();
  await expect
    .poll(async () => (await groups(page)).filter((g) => g.surface === 'wall').map((g) => g.color))
    .toEqual(expect.arrayContaining(['#e8e2d6']));
  expect(
    (await groups(page)).filter((g) => g.surface === 'wall').every((g) => g.color === '#e8e2d6'),
  ).toBe(true);
  expect(await painted()).toBe(4);

  // undo takes the paint off in one step
  await page.getByTestId('materials-dialog').getByRole('button', { name: 'Close' }).click();
  await page.keyboard.press('Control+z');
  await expect.poll(painted).toBe(0);
  await expect
    .poll(async () => (await groups(page)).filter((g) => g.surface === 'wall').length)
    .toBe(1);
});
