import { expect, test, type Page } from '@playwright/test';
import { drawStandardRoom, openApp, project, reloadApp } from './helpers';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const box = async (page: Page, testId: string): Promise<Box> => {
  const b = await page.getByTestId(testId).boundingBox();
  if (!b) throw new Error(`${testId} has no box`);
  return b;
};
const mainBox = async (page: Page): Promise<Box> => {
  const b = await page.locator('main').boundingBox();
  if (!b) throw new Error('main has no box');
  return b;
};
const near = (a: Box, b: Box, tol = 2) =>
  Math.abs(a.x - b.x) <= tol &&
  Math.abs(a.y - b.y) <= tol &&
  Math.abs(a.width - b.width) <= tol &&
  Math.abs(a.height - b.height) <= tol;
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const centre = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

const chooseMode = (page: Page, mode: string) =>
  page.getByTestId('layout-mode').selectOption({ label: mode });

/** Drags a window by its title bar so that its centre ends at (x, y). */
async function dragWindowTo(page: Page, id: string, x: number, y: number): Promise<void> {
  const header = await box(page, `header-${id}`);
  const win = await box(page, `module-${id}`);
  const from = { x: header.x + 24, y: header.y + header.height / 2 };
  const c = centre(win);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + (x - c.x) / 2, from.y + (y - c.y) / 2, { steps: 4 });
  await page.mouse.move(from.x + (x - c.x), from.y + (y - c.y), { steps: 4 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test('Move to swaps the plan and the 3D view in Default', async ({ page }) => {
  const plan0 = await box(page, 'module-plan');
  const view0 = await box(page, 'module-view3d');
  expect(plan0.x).toBeLessThan(view0.x);

  await page.getByTestId('move-plan').selectOption({ label: 'Top right' });

  await expect.poll(async () => near(await box(page, 'module-plan'), view0)).toBe(true);
  expect(near(await box(page, 'module-view3d'), plan0)).toBe(true);
  await expect(page.getByTestId('viewport3d').locator('canvas')).toBeVisible();

  // the splitters keep their meaning: the right column width and the top right height
  const side0 = await box(page, 'module-plan');
  await page.getByTestId('splitter-plan').focus();
  await page.keyboard.press('ArrowLeft');
  await expect
    .poll(async () => (await box(page, 'module-plan')).width)
    .toBeCloseTo(side0.width + 16, -1);
});

test('double-clicking a view header toggles full screen', async ({ page }) => {
  const plan0 = await box(page, 'module-plan');
  await page.getByTestId('header-plan').dblclick({ position: { x: 40, y: 8 } });

  const area = await mainBox(page);
  await expect.poll(async () => near(await box(page, 'module-plan'), area)).toBe(true);
  const wrap = await box(page, 'plan-wrap');
  expect(wrap.width).toBeCloseTo(area.width, 0);
  expect(wrap.height).toBeGreaterThan(area.height - 40);
  await expect(page.getByTestId('module-props')).toHaveAttribute('data-role', 'floating');

  await page.getByTestId('header-plan').dblclick({ position: { x: 40, y: 8 } });
  await expect.poll(async () => near(await box(page, 'module-plan'), plan0)).toBe(true);
  await expect(page.getByTestId('layout-mode')).toHaveValue('default');
});

test('Escape returns from full screen only when it had nothing else to do', async ({ page }) => {
  await page.getByTestId('maximise-plan').click();
  await expect(page.getByTestId('layout-mode')).toHaveValue('fullscreen');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('layout-mode')).toHaveValue('default');
});

test('each layout mode places the views', async ({ page }) => {
  const area = await mainBox(page);

  await chooseMode(page, 'Full screen');
  await expect.poll(async () => near(await box(page, 'module-view3d'), area)).toBe(true);
  // the plan stays laid out under the 3D view, hidden
  expect(near(await box(page, 'module-plan'), area)).toBe(true);
  await expect(page.getByTestId('module-plan')).toHaveAttribute('data-role', 'hidden');
  await page.getByTestId('show-other').click();
  await expect(page.getByTestId('module-plan')).toHaveAttribute('data-role', 'main');
  await expect(page.getByTestId('plan')).toBeVisible();

  await chooseMode(page, 'Split');
  await expect(page.getByTestId('splitter-split')).toBeVisible();
  await expect.poll(async () => (await box(page, 'module-view3d')).x).toBeGreaterThan(area.x + 300);
  const plan = await box(page, 'module-plan');
  const view = await box(page, 'module-view3d');
  expect(plan.x).toBeCloseTo(area.x, 0);
  expect(plan.width + view.width).toBeCloseTo(area.width, 0);
  expect(plan.height).toBeCloseTo(area.height, 0);
  await page.getByTestId('swap-views').click();
  await expect.poll(async () => (await box(page, 'module-view3d')).x).toBeCloseTo(area.x, 0);

  await chooseMode(page, 'Overlay');
  await expect.poll(async () => near(await box(page, 'module-plan'), area)).toBe(true);
  const mini = await box(page, 'module-view3d');
  expect(mini.width).toBeCloseTo(320, 0);
  expect(mini.height).toBeCloseTo(220, 0);
  expect(overlap(mini, await box(page, 'module-props'))).toBe(false);

  await chooseMode(page, 'Default');
  await expect(page.getByTestId('splitter-plan')).toBeVisible();
  await expect(page.getByTestId('module-props')).toHaveAttribute('data-slot', 'bottomRight');
});

test('the canvas element survives every mode change', async ({ page }) => {
  const canvas = page.getByTestId('viewport3d').locator('canvas');
  await canvas.evaluate((el) => {
    (el as HTMLCanvasElement & { __tag?: string }).__tag = 'kept';
  });
  const tagged = () =>
    page.evaluate(
      () => document.querySelector<HTMLCanvasElement & { __tag?: string }>('canvas')?.__tag ?? null,
    );
  for (const mode of ['Full screen', 'Split', 'Overlay', 'Default', 'Overlay', 'Full screen']) {
    await chooseMode(page, mode);
    expect(await tagged()).toBe('kept');
  }
  // the loop ended in Full screen on the 3D view: its button returns to Overlay
  await page.getByTestId('maximise-view3d').click();
  await expect(page.getByTestId('layout-mode')).toHaveValue('overlay');
  await chooseMode(page, 'Default');
  await page.getByTestId('maximise-plan').click();
  await page.getByTestId('maximise-plan').click();
  await page.getByTestId('move-view3d').selectOption({ label: 'Left' });
  expect(await tagged()).toBe('kept');
  await expect(page.locator('canvas')).toHaveCount(1);
});

test('a wall can be drawn on the full-screen plan', async ({ page }) => {
  await page.getByTestId('maximise-plan').click();
  await expect(page.getByTestId('layout-mode')).toHaveValue('fullscreen');
  await drawStandardRoom(page);
  expect(Object.keys((await project(page)).walls)).toHaveLength(4);
  await page.getByTestId('show-other').click();
  await expect(page.getByTestId('viewport3d').locator('canvas')).toBeVisible();
});

test('floating Properties can be dragged, resized, persisted and docked', async ({ page }) => {
  await chooseMode(page, 'Split');
  const area = await mainBox(page);
  const first = await box(page, 'module-props');
  expect(first.width).toBeCloseTo(340, 0);
  expect(first.x + first.width).toBeCloseTo(area.x + area.width - 12, 0);
  expect(first.y).toBeCloseTo(area.y + 12, 0);

  await dragWindowTo(page, 'props', area.x + 600, area.y + 300);
  const moved = await box(page, 'module-props');
  expect(moved.x).toBeLessThan(first.x - 200);
  expect(moved.y).toBeGreaterThanOrEqual(area.y);

  const handle = await box(page, 'props-resize');
  await page.mouse.move(handle.x + 8, handle.y + 8);
  await page.mouse.down();
  await page.mouse.move(handle.x - 52, handle.y - 32, { steps: 5 });
  await page.mouse.up();
  const resized = await box(page, 'module-props');
  expect(resized.width).toBeCloseTo(moved.width - 60, 0);
  expect(resized.height).toBeCloseTo(moved.height - 40, 0);

  // never off the work area
  await dragWindowTo(page, 'props', area.x + area.width + 400, area.y - 300);
  const clamped = await box(page, 'module-props');
  expect(clamped.x + clamped.width).toBeLessThanOrEqual(area.x + area.width + 1);
  expect(clamped.y).toBeGreaterThanOrEqual(area.y - 1);

  const before = await box(page, 'module-props');
  await reloadApp(page);
  await expect(page.getByTestId('layout-mode')).toHaveValue('split');
  expect(near(await box(page, 'module-props'), before)).toBe(true);

  await page.getByTestId('dock-props').click();
  await expect(page.getByTestId('layout-mode')).toHaveValue('default');
  await expect(page.getByTestId('module-props')).toHaveAttribute('data-role', 'docked');
});

test('the Overlay mini window snaps to a free corner and avoids Properties', async ({ page }) => {
  await chooseMode(page, 'Overlay');
  const area = await mainBox(page);
  const mini = () => box(page, 'module-view3d');
  const props = () => box(page, 'module-props');

  // drag near the top left corner
  await dragWindowTo(page, 'view3d', area.x + 250, area.y + 160);
  await expect(page.getByTestId('module-view3d')).toHaveAttribute('data-corner', 'tl');
  await expect.poll(async () => (await mini()).x).toBeCloseTo(area.x + 12, 0);
  expect((await mini()).y).toBeCloseTo(area.y + 12, 0);

  // the top right corner is under Properties, so the window lands on a free corner instead
  await dragWindowTo(page, 'view3d', area.x + area.width - 250, area.y + 160);
  await expect(page.getByTestId('module-view3d')).not.toHaveAttribute('data-corner', 'tr');
  expect(overlap(await mini(), await props())).toBe(false);

  // moving Properties onto the window sends it to another free corner
  const corner = await page.getByTestId('module-view3d').getAttribute('data-corner');
  const c = centre(await mini());
  await dragWindowTo(page, 'props', c.x, c.y);
  await expect
    .poll(async () => page.getByTestId('module-view3d').getAttribute('data-corner'))
    .not.toBe(corner);
  expect(overlap(await mini(), await props())).toBe(false);

  // swapping keeps the same small window position
  await page.getByTestId('swap-views').click();
  await expect(page.getByTestId('module-plan')).toHaveAttribute('data-role', 'mini');
});

test('pop-out switches to Split', async ({ page }) => {
  await page.getByTestId('popout-props').click();
  await expect(page.getByTestId('layout-mode')).toHaveValue('split');
  await expect(page.getByTestId('module-props')).toHaveAttribute('data-role', 'floating');
  await expect(page.getByTestId('dock-props')).toBeVisible();
});

test('Move to arrangements are remembered across a reload', async ({ page }) => {
  await page.getByTestId('move-props').selectOption({ label: 'Left' });
  await expect(page.getByTestId('module-props')).toHaveAttribute('data-slot', 'left');
  await reloadApp(page);
  await expect(page.getByTestId('module-props')).toHaveAttribute('data-slot', 'left');
  await expect(page.getByTestId('module-plan')).toHaveAttribute('data-slot', 'bottomRight');
});

const storedLayout = (page: Page) => page.evaluate(() => localStorage.getItem('rp.layout'));

test('Escape right after choosing Full screen from the Layout select returns to Default', async ({
  page,
}) => {
  await chooseMode(page, 'Full screen');
  await expect(page.getByTestId('layout-mode')).toHaveValue('fullscreen');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('layout-mode')).toHaveValue('default');
  await expect(page.locator('main')).toHaveAttribute('data-layout-mode', 'default');
});

test('Escape during a Properties drag cancels the drag and leaves the layout alone', async ({
  page,
}) => {
  await chooseMode(page, 'Full screen');
  const before = await storedLayout(page);
  const start = await box(page, 'module-props');
  const header = await box(page, 'header-props');
  const from = { x: header.x + 24, y: header.y + header.height / 2 };

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 300, from.y + 200, { steps: 5 });
  expect((await box(page, 'module-props')).x).toBeLessThan(start.x - 200);
  await page.keyboard.press('Escape');
  await expect.poll(async () => near(await box(page, 'module-props'), start)).toBe(true);
  await page.mouse.up();

  await expect(page.getByTestId('layout-mode')).toHaveValue('fullscreen');
  expect(near(await box(page, 'module-props'), start)).toBe(true);
  expect(await storedLayout(page)).toBe(before);
});

test('a cancelled mini window drag does not pin it, and a resize keeps its corner', async ({
  page,
}) => {
  await chooseMode(page, 'Overlay');
  const mini = page.getByTestId('module-view3d');
  const corner = await mini.getAttribute('data-corner');
  const rest = await box(page, 'module-view3d');
  const header = await box(page, 'header-view3d');
  const from = { x: header.x + 24, y: header.y + header.height / 2 };

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 400, from.y - 100, { steps: 5 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(mini).toHaveAttribute('data-corner', corner!);
  await expect.poll(async () => near(await box(page, 'module-view3d'), rest)).toBe(true);
  expect(await mini.getAttribute('style')).not.toMatch(/left|top|right|bottom/);

  // shrinking the window moves it, never the stored corner
  const stored = async () =>
    (JSON.parse((await storedLayout(page)) ?? '{}') as { miniCorner?: string }).miniCorner;
  const before = await stored();
  await page.setViewportSize({ width: 1100, height: 640 });
  await expect(page.locator('main')).toHaveAttribute('data-layout-mode', 'overlay');
  expect(await stored()).toBe(before);
  expect(await mini.getAttribute('style')).not.toMatch(/left|top|right|bottom/);
});

test('the mini window returns to its chosen corner after the window shrinks and grows back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await chooseMode(page, 'Overlay');
  const mini = page.getByTestId('module-view3d');
  // make Properties shorter, so the bottom right corner is free at this size
  const handle = await box(page, 'props-resize');
  await page.mouse.move(handle.x + 8, handle.y + 8);
  await page.mouse.down();
  await page.mouse.move(handle.x + 8, handle.y - 92, { steps: 5 });
  await page.mouse.up();
  const area = await mainBox(page);
  await dragWindowTo(page, 'view3d', area.x + area.width - 200, area.y + area.height - 150);
  await expect(mini).toHaveAttribute('data-corner', 'br');

  // The window's corner follows the work area through a ResizeObserver, the store and a render,
  // so it settles after the viewport changes. Wait for each real condition instead of reading at once.
  await page.setViewportSize({ width: 1400, height: 700 });
  await expect.poll(async () => (await mainBox(page)).height).toBeLessThan(area.height - 100);
  await expect
    .poll(async () => overlap(await box(page, 'module-view3d'), await box(page, 'module-props')))
    .toBe(false);

  await page.setViewportSize({ width: 1400, height: 900 });
  await expect(mini).toHaveAttribute('data-corner', 'br');
  await expect
    .poll(async () => {
      const back = await mainBox(page);
      const m = await box(page, 'module-view3d');
      return [m.x + m.width - (back.x + back.width), m.y + m.height - (back.y + back.height)].map(
        Math.round,
      );
    })
    .toEqual([-12, -12]);
  const stored = JSON.parse((await storedLayout(page)) ?? '{}') as { miniCorner?: string };
  expect(stored.miniCorner).toBe('br');
});
