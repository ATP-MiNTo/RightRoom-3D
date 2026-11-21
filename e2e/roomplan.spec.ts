import { expect, test, type Page } from '@playwright/test';
import {
  clickAt,
  drawStandardRoom,
  openApp,
  pickObject,
  project,
  tool,
  waitSaved,
} from './helpers';

async function openProjects(page: Page) {
  if (!(await page.getByTestId('projects-dialog').isVisible()))
    await page.getByTestId('open-projects').click();
  await expect(page.getByTestId('projects-dialog')).toBeVisible();
}

test('a project exported as .roomplan imports into a fresh browser unchanged', async ({
  page,
  browser,
}) => {
  await openApp(page);

  // a project of its own, with a colour material on the floor
  await openProjects(page);
  await page.getByTestId('new-project-name').fill('Roomplan trip');
  await page.getByTestId('create-project').click();
  await expect(page.getByTestId('open-projects')).toHaveText('Roomplan trip');

  await page.getByTestId('open-materials').click();
  const materials = page.getByTestId('materials-dialog');
  await materials.getByTestId('new-material-name').fill('Sage paint');
  await materials.getByTestId('new-material-hex').fill('#8a9a5b');
  await materials.getByTestId('add-material').click();
  await expect(materials.getByTestId('material-row')).toHaveCount(1);
  await materials.getByRole('button', { name: 'Close' }).click();

  await drawStandardRoom(page);
  await tool(page, 'select');
  await clickAt(page, 3000, 2000);
  await page.getByTestId('floor-material').selectOption({ label: 'Sage paint' });

  // a cabinet saved as a library item (with a drawn thumbnail) and linked
  await pickObject(page, 'cabinet');
  await page.getByTestId('library-name').fill('Trip cabinet');
  await page.getByTestId('library-save').click();
  await expect
    .poll(async () => Object.values((await project(page)).objects)[0]?.linkMode)
    .toBe('linked');
  await pickObject(page, 'library');
  await expect(page.getByTestId('library-thumb-Trip cabinet')).toHaveAttribute(
    'data-state',
    'image',
  );
  await waitSaved(page);
  const original = await project(page);
  expect(Object.values(original.variants).some((v) => v.floorMaterialId)).toBe(true);

  // export from the Projects dialog
  await openProjects(page);
  const downloading = page.waitForEvent('download');
  await page.getByTestId('export-project-Roomplan trip').click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('Roomplan trip.roomplan');
  const file = await download.path();
  await expect(page.getByTestId('projects-dialog').getByTestId('message')).toContainText(
    'Exported “Roomplan trip”',
  );

  // a fresh browser context has its own, empty IndexedDB
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const fresh = await context.newPage();
  await openApp(fresh);
  await openProjects(fresh);
  await fresh.getByTestId('import-project-file').setInputFiles(file);
  await expect(fresh.getByTestId('open-projects')).toHaveText('Roomplan trip');
  await expect(fresh.getByTestId('projects-dialog')).toBeHidden();

  expect(await project(fresh)).toEqual(original);
  expect(await fresh.evaluate(() => window.__RP_TEST__.getHistory())).toEqual({
    cursor: 0,
    lastSeq: 0,
  });
  // the library item came along with its thumbnail, and the floor material with it
  await pickObject(fresh, 'library');
  await expect(fresh.getByTestId('library-thumb-Trip cabinet')).toHaveAttribute(
    'data-state',
    'image',
  );
  await fresh.getByTestId('open-materials').click();
  const row = fresh.getByTestId('materials-dialog').getByTestId('material-row');
  await expect(row).toHaveCount(1);
  await expect(row.getByLabel('Material name')).toHaveValue('Sage paint');
  await expect(row.getByLabel('Colour hex')).toHaveValue('#8a9a5b');

  // a second import of the same file into the first browser becomes a new project
  await openProjects(page);
  await page.getByTestId('import-project-file').setInputFiles(file);
  await expect(page.getByTestId('projects-dialog')).toBeHidden();
  const copy = await project(page);
  expect(copy.id).not.toBe(original.id);
  expect({ ...copy, id: original.id }).toEqual(original);
  await context.close();
});

test('a file that is not a .roomplan is refused with a message', async ({ page }) => {
  await openApp(page);
  await openProjects(page);
  await page.getByTestId('import-project-file').setInputFiles({
    name: 'notes.roomplan',
    mimeType: 'application/zip',
    buffer: Buffer.from('not a zip'),
  });
  await expect(page.getByTestId('projects-dialog').getByTestId('message')).toContainText(
    'not a valid .roomplan zip',
  );
  await expect(page.getByTestId('projects-dialog')).toBeVisible();
});
