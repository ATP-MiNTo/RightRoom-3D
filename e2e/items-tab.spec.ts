import { expect, test } from '@playwright/test';
import { drawStandardRoom, openApp, project } from './helpers';

test('the Items tab lists every object and selects several of them', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await page.getByTestId('add-cabinet').click();
  await page.getByTestId('add-box').click();
  await page.getByTestId('add-shelf').click();
  const objects = Object.values((await project(page)).objects);
  expect(objects).toHaveLength(3);

  await expect(page.getByTestId('props-tab-properties')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('props-tab-items').click();
  await expect(page.getByTestId('items-panel')).toBeVisible();
  await expect(page.getByRole('treeitem')).toHaveCount(3);
  const names = await page.locator('.item-name').allTextContents();
  expect(names).toEqual(
    [...names].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
  );

  // click one, Ctrl-click another: both are selected, and the multi-object panel follows
  const [first, second] = names;
  await page.getByRole('treeitem').filter({ hasText: first! }).first().click();
  await page
    .getByRole('treeitem')
    .filter({ hasText: second! })
    .first()
    .click({
      modifiers: ['Control'],
    });
  const picked = await page.evaluate(() => window.__RP_TEST__.getUi().selection);
  expect(picked.kind).toBe('object');
  expect(picked.ids).toHaveLength(2);
  expect(new Set(picked.ids).size).toBe(2);
  await expect(page.getByRole('treeitem', { selected: true })).toHaveCount(2);

  // the Properties tab shows the selection of two objects
  await page.getByTestId('props-tab-properties').click();
  await expect(page.getByTestId('multi-panel')).toBeVisible();

  // Shift selects the range
  await page.getByTestId('props-tab-items').click();
  await page.getByRole('treeitem').first().click();
  await page
    .getByRole('treeitem')
    .last()
    .click({ modifiers: ['Shift'] });
  const all = await page.evaluate(() => window.__RP_TEST__.getUi().selection.ids);
  expect(all).toHaveLength(3);
});
