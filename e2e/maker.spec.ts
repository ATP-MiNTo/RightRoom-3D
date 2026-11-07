import { expect, test, type Page } from '@playwright/test';
import { drawStandardRoom, openApp, project } from './helpers';

const extent = (page: Page, id: string) =>
  page.evaluate((oid) => {
    const box = window.__RP_TEST__.objectBox(oid);
    return box ? [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z] : null;
  }, id);

async function fill(page: Page, testId: string, text: string) {
  await page.getByTestId(testId).fill(text);
  await page.getByTestId(testId).press('Enter');
}

const linkedCopy = async (page: Page) =>
  Object.values((await project(page)).objects).find((o) => o.linkMode === 'linked');

test('build a stool in the 3D maker, place it, edit it and watch the linked copy follow', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openApp(page);
  await drawStandardRoom(page);

  // open the maker from the Library
  await page.getByTestId('open-library').click();
  await page.getByTestId('maker-open').click();
  await expect(page.getByTestId('maker-view')).toBeVisible();
  // one WebGL canvas: the design view is gone
  await expect(page.locator('canvas')).toHaveCount(1);
  await expect(page.getByTestId('viewport3d')).toHaveCount(0);
  // the design toolbar is hidden; the maker has its own
  await expect(page.getByTestId('open-projects')).toHaveCount(0);
  await expect(page.getByTestId('tool-select')).toHaveCount(0);

  // a box 800 x 400 x 800 with a cylinder subtracted through the middle
  await page.getByTestId('maker-add-box').click();
  await fill(page, 'maker-w', '800 mm');
  await fill(page, 'maker-h', '400 mm');
  await fill(page, 'maker-d', '800 mm');
  await page.getByTestId('maker-add-cylinder').click();
  await fill(page, 'maker-radius', '100 mm');
  await fill(page, 'maker-h', '1000 mm');
  await page.getByTestId('maker-op-1').click();
  await expect(page.getByTestId('maker-op-1')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('maker-result')).toHaveText(
    'Result 80 cm wide, 80 cm deep, 40 cm high',
  );

  // leaving with unsaved changes asks first; cancelling stays
  page.once('dialog', (d) => void d.dismiss());
  await page.getByTestId('maker-back').click();
  await expect(page.getByTestId('maker-view')).toBeVisible();

  await page.getByTestId('maker-save').click();
  await page.getByTestId('maker-name').fill('Test stool');
  await page.getByTestId('maker-save-confirm').click();
  await expect(page.getByTestId('maker-view')).toHaveCount(0);
  await expect(page.getByTestId('message')).toHaveText(/Saved "Test stool" to the library/);
  await expect(page.getByTestId('library-item-Test stool')).toBeVisible();

  // placed like any library item: the rendered box is the bounds of the result
  await page.getByTestId('place-linked-Test stool').click();
  await expect.poll(async () => (await linkedCopy(page))?.name).toBe('Test stool');
  const placed = (await linkedCopy(page))!;
  await expect
    .poll(() => extent(page, placed.id))
    .toEqual([expect.closeTo(800, 3), expect.closeTo(400, 3), expect.closeTo(800, 3)]);
  const box = await page.evaluate((id) => window.__RP_TEST__.objectBox(id), placed.id);
  expect(box!.min.y).toBeCloseTo(0, 3);

  // edit it: widen the box and save; the linked copy follows
  await page.getByTestId('library-edit-Test stool').click();
  await expect(page.getByTestId('maker-shape-1')).toBeVisible();
  await page.getByTestId('maker-shape-0').click();
  await fill(page, 'maker-w', '1000 mm');
  await page.getByTestId('maker-save').click();
  await expect(page.getByTestId('maker-name')).toHaveValue('Test stool');
  await page.getByTestId('maker-save-confirm').click();
  await expect(page.getByTestId('maker-view')).toHaveCount(0);
  await expect
    .poll(() => extent(page, placed.id))
    .toEqual([expect.closeTo(1000, 3), expect.closeTo(400, 3), expect.closeTo(800, 3)]);
  const p = await project(page);
  expect(Object.values(p.objects).filter((o) => o.libraryItemId)).toHaveLength(1);

  // nothing changed, so Back asks nothing
  await page.getByTestId('maker-open').click();
  page.once('dialog', () => {
    throw new Error('Back asked although nothing changed');
  });
  await page.getByTestId('maker-back').click();
  await expect(page.getByTestId('maker-view')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a result with nothing left is refused and nothing is saved', async ({ page }) => {
  await openApp(page);
  await page.getByTestId('open-library').click();
  await page.getByTestId('maker-open').click();
  await page.getByTestId('maker-add-box').click();
  await page.getByTestId('maker-add-box').click();
  await fill(page, 'maker-w', '500 mm');
  await page.getByTestId('maker-op-1').click();
  await expect(page.getByTestId('maker-result')).toHaveText('Nothing is left to show.');
  await page.getByTestId('maker-save').click();
  await page.getByTestId('maker-name').fill('Ghost');
  await page.getByTestId('maker-save-confirm').click();
  await expect(page.getByTestId('maker-status')).toContainText('Nothing is left');
  await expect(page.getByTestId('maker-view')).toBeVisible();
});
