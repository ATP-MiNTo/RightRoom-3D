import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { drawStandardRoom, openApp, project } from './helpers';

const sofa = fileURLToPath(new URL('./fixtures/sofa.glb', import.meta.url));

test('a sofa imported as GLB shows exactly 200 x 90 x 85 cm after typing them', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);

  await page.getByTestId('import-glb-input').setInputFiles(sofa);
  await expect(page.getByTestId('glb-dialog')).toBeVisible();
  // the fixture is a 160 x 70 x 60 cm box
  await expect(page.getByTestId('glb-w')).toHaveValue('160');
  await expect(page.getByTestId('glb-triangles')).toContainText('12 triangles');

  await page.getByTestId('glb-keep-ratio').uncheck();
  await page.getByTestId('glb-w').fill('200');
  await page.getByTestId('glb-d').fill('90');
  await page.getByTestId('glb-h').fill('85');
  await page.getByTestId('glb-confirm').click();

  await expect(page.getByTestId('object-panel')).toBeVisible();
  await expect(page.getByTestId('object-w')).toHaveValue('200');
  await expect(page.getByTestId('object-d')).toHaveValue('90');
  await expect(page.getByTestId('object-h')).toHaveValue('85');

  const p = await project(page);
  const [object] = Object.values(p.objects);
  const part = p.parts[object!.partIds[0]!]!;
  expect(part.shape).toMatchObject({ kind: 'mesh', size: { x: 2000, y: 850, z: 900 } });

  // the rendered model has the same bounds
  await expect
    .poll(async () => {
      const box = await page.evaluate((id) => window.__RP_TEST__.objectBox(id), object!.id);
      return box ? [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z] : null;
    })
    .toEqual([expect.closeTo(2000, 2), expect.closeTo(850, 2), expect.closeTo(900, 2)]);
});

test('a resized and rotated sofa keeps the typed size and stays within its footprint', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await page.getByTestId('import-glb-input').setInputFiles(sofa);
  await page.getByTestId('glb-keep-ratio').uncheck();
  await page.getByTestId('glb-w').fill('200');
  await page.getByTestId('glb-d').fill('90');
  await page.getByTestId('glb-h').fill('85');
  await page.getByTestId('glb-confirm').click();
  await expect(page.getByTestId('object-panel')).toBeVisible();
  const [object] = Object.values((await project(page)).objects);

  const extent = () =>
    page.evaluate((id) => {
      const box = window.__RP_TEST__.objectBox(id);
      return box ? [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z] : null;
    }, object!.id);

  await page.getByTestId('object-w').fill('300');
  await page.getByTestId('object-w').press('Enter');
  await expect(page.getByTestId('object-w')).toHaveValue('300');
  await expect
    .poll(extent)
    .toEqual([expect.closeTo(3000, 2), expect.closeTo(850, 2), expect.closeTo(900, 2)]);

  await page.getByTestId('mirror-object').click();
  await expect
    .poll(extent)
    .toEqual([expect.closeTo(3000, 2), expect.closeTo(850, 2), expect.closeTo(900, 2)]);

  await page.getByTestId('object-rotation').fill('90');
  await page.getByTestId('object-rotation').press('Enter');
  await expect
    .poll(extent)
    .toEqual([expect.closeTo(900, 2), expect.closeTo(850, 2), expect.closeTo(3000, 2)]);

  await page.getByTestId('object-d').fill('120');
  await page.getByTestId('object-d').press('Enter');
  await expect
    .poll(extent)
    .toEqual([expect.closeTo(1200, 2), expect.closeTo(850, 2), expect.closeTo(3000, 2)]);
});

test('keeping proportions scales the other sizes from one typed value', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await page.getByTestId('import-glb-input').setInputFiles(sofa);
  await page.getByTestId('glb-w').fill('320');
  await expect(page.getByTestId('glb-d')).toHaveValue('140');
  await expect(page.getByTestId('glb-h')).toHaveValue('120');
});
