import { crc32, deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { clickAt, drawChain, openApp, project, reloadApp, tool } from './helpers';

/** A small PNG built in code: a 2 x 2 tile pattern with grout lines, lit by a yellow lamp. */
function tilePng(size = 160): Buffer {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const grout = x % (size / 2) < 3 || y % (size / 2) < 3;
      const shade = grout ? 90 : 200 - (((x * 7 + y * 13) % 17) | 0);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = shade;
      raw[o + 1] = Math.round(shade * 0.88);
      raw[o + 2] = Math.round(shade * 0.6);
      raw[o + 3] = 255;
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const groups = (page: Page) => page.evaluate(() => window.__RP_TEST__.materialGroups());

test('a photo calibrated at 60 x 60 cm shows exactly 6 tiles across a 360 cm floor, and survives a reload', async ({
  page,
}) => {
  await openApp(page);

  // a floor exactly 360 cm wide (inner faces)
  await drawChain(
    page,
    [1000, 1000],
    [
      { dir: 'right', cm: 360 },
      { dir: 'down', cm: 300 },
      { dir: 'left', cm: 360 },
      { dir: 'up', cm: 300 },
    ],
  );
  await expect.poll(async () => Object.keys((await project(page)).rooms).length).toBe(1);

  // upload a photo: the calibration popup opens
  await page.getByTestId('open-materials').click();
  const materials = page.getByTestId('materials-dialog');
  await materials
    .getByTestId('photo-upload')
    .setInputFiles({ name: 'Test tile.png', mimeType: 'image/png', buffer: tilePng() });
  const popup = page.getByRole('dialog', { name: 'Calibrate material' });
  await expect(popup).toBeVisible();
  await expect(popup.getByTestId('cal-name')).toHaveValue('Test tile');
  await expect(popup.getByTestId('photo-view')).toBeVisible();
  await expect(popup.getByRole('button', { name: /corner$/ })).toHaveCount(4);
  // the live preview arrives from the worker
  await expect(popup.getByTestId('preview-status')).toBeHidden();

  // one tile is 60 x 60 cm
  await popup.getByTestId('size-w').fill('60');
  await popup.getByTestId('size-h').fill('60');
  await popup.getByTestId('cal-name').fill('Test tile');
  await popup.getByTestId('cal-save').click();
  await expect(popup).toBeHidden();

  const row = materials.getByTestId('material-row');
  await expect(row).toHaveCount(1);
  await expect(row.getByText('Photo')).toBeVisible();
  await materials.getByRole('button', { name: 'Close' }).click();

  // apply it to the floor
  await tool(page, 'select');
  // away from the room's labels, which sit on the middle lines
  await clickAt(page, 2000, 1900);
  await expect(page.getByTestId('room-panel')).toBeVisible();
  await page.getByTestId('floor-material').selectOption({ label: 'Test tile' });
  const materialId = Object.values((await project(page)).variants)[0]!.floorMaterialId!;

  const floor = async () => (await groups(page)).find((g) => g.surface === 'floor');
  await expect.poll(async () => (await floor())?.map).toBe(true);
  const g = (await floor())!;
  expect(g.key).toBe(materialId);
  expect(g.normalMap).toBe(true);
  expect(g.color).toBe('#ffffff');
  // UVs are metres: the floor is 3.6 m across and a tile 0.6 m, so 6 tiles
  expect(g.uvSpan.u).toBeCloseTo(3.6, 6);
  expect(g.uvSpan.u * g.repeat!.x).toBeCloseTo(6, 6);
  expect(g.repeat!.x).toBeCloseTo(1000 / 600, 9);
  expect(g.repeat!.y).toBeCloseTo(1000 / 600, 9);

  // reload: the material, its textures and the applied floor all come back
  await page.evaluate(() => window.__RP_TEST__.flushSave());
  await reloadApp(page);
  await expect.poll(async () => (await floor())?.map).toBe(true);
  const again = (await floor())!;
  expect(again.key).toBe(materialId);
  expect(again.uvSpan.u * again.repeat!.x).toBeCloseTo(6, 6);

  // calibrate again opens the popup from the stored original and settings
  await page.getByTestId('open-materials').click();
  await page.getByTestId(`material-calibrate-${materialId}`).click();
  const reopened = page.getByRole('dialog', { name: 'Calibrate material' });
  await expect(reopened.getByTestId('cal-name')).toHaveValue('Test tile');
  await expect(reopened.getByTestId('size-w')).toHaveValue('60');
  await reopened.getByTestId('size-w').fill('30');
  await reopened.getByTestId('size-h').fill('30');
  await reopened.getByTestId('cal-save').click();
  await expect(reopened).toBeHidden();
  // the same material, now 30 cm tiles: 12 across the floor
  await expect.poll(async () => (await floor())?.repeat?.x).toBeCloseTo(1000 / 300, 9);
  expect((await floor())!.uvSpan.u * (await floor())!.repeat!.x).toBeCloseTo(12, 6);
});

test('an unreadable file shows a friendly message and opens no popup', async ({ page }) => {
  await openApp(page);
  await page.getByTestId('open-materials').click();
  const materials = page.getByTestId('materials-dialog');
  await materials
    .getByTestId('photo-upload')
    .setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a png') });
  await expect(materials.getByTestId('upload-error')).toContainText('could not be read');
  await expect(page.getByRole('dialog', { name: 'Calibrate material' })).toHaveCount(0);
  await materials
    .getByTestId('photo-upload')
    .setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(materials.getByTestId('upload-error')).toContainText('not a supported photo');
});
