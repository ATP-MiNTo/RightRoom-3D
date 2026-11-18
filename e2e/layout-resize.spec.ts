import { expect, test, type Page } from '@playwright/test';
import { openApp, reloadApp } from './helpers';

const box = async (page: Page, testId: string) => {
  const b = await page.getByTestId(testId).boundingBox();
  if (!b) throw new Error(`${testId} has no box`);
  return b;
};

// The two dividers cross mid-height, so grab the vertical one near the top and the horizontal one near its left end.
async function grab(page: Page, testId: string): Promise<{ x: number; y: number }> {
  const b = await box(page, testId);
  return testId === 'splitter-plan'
    ? { x: b.x + b.width / 2, y: b.y + b.height * 0.2 }
    : { x: b.x + b.width * 0.8, y: b.y + b.height / 2 };
}

async function dragBy(page: Page, testId: string, dx: number, dy: number): Promise<void> {
  const { x, y } = await grab(page, testId);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test('dragging the vertical divider resizes the plan and the 3D view', async ({ page }) => {
  const plan0 = await box(page, 'plan-wrap');
  const view0 = await box(page, 'viewport3d');
  const canvas0 = (await page.getByTestId('viewport3d').locator('canvas').boundingBox())!;

  await dragBy(page, 'splitter-plan', -150, 0);

  await expect
    .poll(async () => (await box(page, 'viewport3d')).width)
    .toBeCloseTo(view0.width + 150, -1);
  const plan1 = await box(page, 'plan-wrap');
  expect(plan1.width).toBeLessThan(plan0.width - 100);
  // R3F puts the test id on its container div, so measure the canvas element itself.
  const canvasBox = page.getByTestId('viewport3d').locator('canvas');
  await expect(canvasBox).toBeVisible();
  await expect
    .poll(async () => (await canvasBox.boundingBox())?.width ?? 0)
    .toBeGreaterThan(canvas0.width + 100);
});

test('dragging the horizontal divider resizes the 3D view and the panel', async ({ page }) => {
  const view0 = await box(page, 'viewport3d');
  const panel0 = await box(page, 'panel');

  await dragBy(page, 'splitter-viewport', 0, 120);

  await expect
    .poll(async () => (await box(page, 'viewport3d')).height)
    .toBeGreaterThan(view0.height + 100);
  expect((await box(page, 'panel')).height).toBeLessThan(panel0.height - 100);
});

test('sizes persist across a reload', async ({ page }) => {
  await dragBy(page, 'splitter-plan', -120, 0);
  await dragBy(page, 'splitter-viewport', 0, 100);
  const side = await box(page, 'viewport3d');
  const panel = await box(page, 'panel');

  await reloadApp(page);

  const side1 = await box(page, 'viewport3d');
  const panel1 = await box(page, 'panel');
  expect(Math.abs(side1.width - side.width)).toBeLessThan(2);
  expect(Math.abs(side1.height - side.height)).toBeLessThan(2);
  expect(Math.abs(panel1.height - panel.height)).toBeLessThan(2);
});

test('double-clicking a divider restores the default size', async ({ page }) => {
  const view0 = await box(page, 'viewport3d');
  const panel0 = await box(page, 'panel');
  await dragBy(page, 'splitter-plan', -150, 0);
  await dragBy(page, 'splitter-viewport', 0, 100);
  await expect
    .poll(async () => (await box(page, 'viewport3d')).width)
    .toBeGreaterThan(view0.width + 100);

  const plan = await grab(page, 'splitter-plan');
  await page.mouse.dblclick(plan.x, plan.y);
  await expect.poll(async () => (await box(page, 'viewport3d')).width).toBeCloseTo(view0.width, -1);
  const viewport = await grab(page, 'splitter-viewport');
  await page.mouse.dblclick(viewport.x, viewport.y);

  await expect.poll(async () => (await box(page, 'viewport3d')).width).toBeCloseTo(view0.width, -1);
  await expect
    .poll(async () => (await box(page, 'viewport3d')).height)
    .toBeCloseTo(view0.height, -1);
  expect(Math.abs((await box(page, 'panel')).height - panel0.height)).toBeLessThan(2);
});

test('the keyboard resizes a focused divider', async ({ page }) => {
  const view0 = await box(page, 'viewport3d');
  const splitter = page.getByTestId('splitter-plan');
  await splitter.focus();

  await page.keyboard.press('ArrowLeft');
  await expect
    .poll(async () => (await box(page, 'viewport3d')).width)
    .toBeCloseTo(view0.width + 16, -1);
  await page.keyboard.press('Shift+ArrowLeft');
  await expect
    .poll(async () => (await box(page, 'viewport3d')).width)
    .toBeCloseTo(view0.width + 80, -1);
  await expect(splitter).toHaveAttribute('aria-valuenow', String(Math.round(view0.width + 80)));

  await page.keyboard.press('Home');
  await expect(splitter).toHaveAttribute('aria-valuenow', '320');
  await page.keyboard.press('End');
  await expect.poll(async () => (await box(page, 'plan-wrap')).width).toBeCloseTo(320, -1);
});

test('shortcuts still work while a divider has focus', async ({ page }) => {
  const openSnap = () => page.getByRole('button', { name: /^Snap/ }).hover();
  const clearance = page.getByTestId('helper-clearance');
  await openSnap();
  const before = await clearance.isChecked();
  // the menu closes shortly after the pointer leaves; with a taller toolbar it could cover the divider
  await page.mouse.move(800, 500);
  await expect(clearance).toBeHidden();
  const { x, y } = await grab(page, 'splitter-plan');
  // Leave the Snap menu first so its open panel does not sit over the divider.
  await page.mouse.move(5, 400);
  await expect(page.getByLabel('Snap options')).toBeHidden();
  await page.mouse.click(x, y);
  await expect(page.getByTestId('splitter-plan')).toBeFocused();

  await page.keyboard.press('5');
  await openSnap();
  await expect(clearance).toBeChecked({ checked: !before });
  await page.keyboard.press('5');
  await expect(clearance).toBeChecked({ checked: before });
});

test('stored sizes are applied before the first paint', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('rp.layout', JSON.stringify({ sideW: 520, viewportH: null }));
    const w = window as unknown as { __sideWAtFirstMain?: string };
    const mo = new MutationObserver(() => {
      const main = document.querySelector('main');
      if (!main) return;
      w.__sideWAtFirstMain = main.style.getPropertyValue('--side-w');
      mo.disconnect();
    });
    mo.observe(document, { childList: true, subtree: true });
  });
  await reloadApp(page);

  expect(
    await page.evaluate(
      () => (window as unknown as { __sideWAtFirstMain?: string }).__sideWAtFirstMain,
    ),
  ).toBe('520px');
});
