import { expect, test } from '@playwright/test';
import { openApp, reloadApp } from './helpers';

test('a colour material added in the Materials dialog is still listed after a reload', async ({
  page,
}) => {
  await openApp(page);
  await page.getByTestId('open-materials').click();
  const dialog = page.getByTestId('materials-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('No materials yet.')).toBeVisible();

  await dialog.getByTestId('new-material-name').fill('Sage paint');
  await dialog.getByTestId('new-material-hex').fill('#8a9a5b');
  await dialog.getByTestId('add-material').click();
  const row = dialog.getByTestId('material-row');
  await expect(row).toHaveCount(1);
  await expect(row.getByLabel('Material name')).toHaveValue('Sage paint');
  await expect(dialog.getByText('No materials yet.')).toBeHidden();

  await reloadApp(page);
  await page.getByTestId('open-materials').click();
  const again = page.getByTestId('materials-dialog').getByTestId('material-row');
  await expect(again).toHaveCount(1);
  await expect(again.getByLabel('Material name')).toHaveValue('Sage paint');
  await expect(again.getByLabel('Colour hex')).toHaveValue('#8a9a5b');
});
