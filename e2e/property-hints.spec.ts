import { expect, test } from '@playwright/test';
import { clickAt, drawStandardRoom, openApp, tool } from './helpers';

test('the thickness hint explains itself on hover and a pinned one closes on Escape', async ({
  page,
}) => {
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

  // Pin it, then Escape closes the hint and keeps the selection.
  await page.getByTestId('hint-wall-thickness').click();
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
  await page.keyboard.press('w');
  await expect(page.getByTestId('tool-wall')).toHaveAttribute('aria-pressed', 'true');
});

test('Escape while hovering a hint still clears the selection', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await tool(page, 'select');
  await clickAt(page, 3000, 1000);
  await expect(page.getByTestId('wall-panel')).toBeVisible();

  await page.getByTestId('hint-wall-thickness').hover();
  await expect(page.getByRole('tooltip')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('wall-panel')).toHaveCount(0);
});

test('a pinned hint stays open when you click inside it', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await tool(page, 'select');
  await clickAt(page, 3000, 1000);

  await page.getByTestId('hint-wall-thickness').click();
  const tip = page.getByRole('tooltip');
  await expect(tip).toBeVisible();
  await tip.click();
  await expect(tip).toBeVisible();
  await expect(page.getByTestId('wall-panel')).toBeVisible();
});
