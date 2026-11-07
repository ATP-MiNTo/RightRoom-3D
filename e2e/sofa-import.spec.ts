import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { drawStandardRoom, openApp, project } from './helpers';

const sofa = fileURLToPath(new URL('./fixtures/sofa.glb', import.meta.url));
const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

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

// make-compressed-glbs.mjs writes the same 160 x 70 x 60 cm box with each compression
for (const [label, file] of [
  ['Draco', 'sofa-draco.glb'],
  ['Meshopt', 'sofa-meshopt.glb'],
] as const) {
  test(`a ${label} compressed model imports, is placed and renders at its size`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openApp(page);
    await drawStandardRoom(page);

    await page.getByTestId('import-glb-input').setInputFiles(fixture(file));
    await expect(page.getByTestId('glb-dialog')).toBeVisible();
    await expect(page.getByTestId('message')).toHaveCount(0);
    await expect(page.getByTestId('glb-w')).toHaveValue('160');
    await expect(page.getByTestId('glb-triangles')).toContainText('12 triangles');
    await page.getByTestId('glb-confirm').click();

    await expect(page.getByTestId('object-panel')).toBeVisible();
    const [object] = Object.values((await project(page)).objects);
    expect(object).toBeDefined();
    // the rendered model, decoded from the compressed bytes, has the box's bounds
    await expect
      .poll(async () => {
        const box = await page.evaluate((id) => window.__RP_TEST__.objectBox(id), object!.id);
        return box ? [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z] : null;
      })
      .toEqual([expect.closeTo(1600, 2), expect.closeTo(600, 2), expect.closeTo(700, 2)]);
    await expect(page.getByTestId('message')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('a model that needs an extension we cannot decode says which one', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  const json = Buffer.from(
    JSON.stringify({ asset: { version: '2.0' }, extensionsRequired: ['KHR_texture_basisu'] }),
  );
  const padded = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + padded.length, 8);
  header.writeUInt32LE(padded.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  await page.getByTestId('import-glb-input').setInputFiles({
    name: 'ktx.glb',
    mimeType: 'model/gltf-binary',
    buffer: Buffer.concat([header, padded]),
  });
  await expect(page.getByTestId('message')).toContainText('KHR_texture_basisu extension');
  await expect(page.getByTestId('glb-dialog')).toHaveCount(0);
});
