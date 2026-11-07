import { expect, test } from '@playwright/test';
import { clickAt, drawStandardRoom, openApp, tool } from './helpers';

test('the thickness hint explains itself on hover and hides on Escape', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await tool(page, 'select');
  await clickAt(page, 3000, 1000);
  await expect(page.getByTestId('wall-panel')).toBeVisible();

  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await page.getByTestId('hint-wall-thickness').hover();
  const tip = page.getByRole('tooltip');
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('How thick the wall is');

  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
  await expect(page.getByTestId('wall-panel')).toBeVisible();
});

test('the hint opens from the keyboard without leaving the field it follows', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await tool(page, 'select');
  await clickAt(page, 3000, 1000);

  await page.getByTestId('wall-thickness').focus();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByTestId('hint-wall-thickness')).toBeFocused();
  await expect(page.getByRole('tooltip')).toContainText('How thick the wall is');
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('wall-panel')).toBeVisible();
});
