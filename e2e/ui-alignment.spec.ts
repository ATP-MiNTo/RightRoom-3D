import { expect, test, type Locator, type Page } from '@playwright/test';
import { drawStandardRoom, openApp, openLighting, pickObject, tool } from './helpers';

/** Left and right edge of every row's control, in the grid's control column. */
const controlEdges = (panel: Locator) =>
  panel
    .locator('.field > input, .field > select, .material-picker-control > select')
    .evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return { left: r.left, right: r.right };
      }),
    );

const spread = (values: number[]) => Math.max(...values) - Math.min(...values);

async function expectAligned(page: Page) {
  const panel = page.getByTestId('object-panel');
  const edges = await controlEdges(panel);
  expect(edges.length).toBeGreaterThan(8);
  expect(spread(edges.map((e) => e.left))).toBeLessThanOrEqual(1);
  expect(spread(edges.map((e) => e.right))).toBeLessThanOrEqual(1);
  const box = (await page.getByTestId('module-props').boundingBox())!;
  for (const e of edges) {
    expect(e.left).toBeGreaterThanOrEqual(box.x);
    expect(e.right).toBeLessThanOrEqual(box.x + box.width);
  }
}

async function selectCabinet(page: Page) {
  await openApp(page);
  await drawStandardRoom(page);
  await tool(page, 'select');
  await pickObject(page, 'cabinet');
  await page.mouse.move(400, 400);
}

test('property rows line up, docked and in the floating window', async ({ page }) => {
  await selectCabinet(page);
  await expectAligned(page);
  await page.getByTestId('popout-props').click();
  await expect(page.getByTestId('module-props')).toHaveAttribute('data-role', 'floating');
  await expectAligned(page);
});

/** The visible controls of each toolbar row, and whether anything wraps or overflows. */
const toolbarRows = (page: Page) =>
  page.locator('.toolbar-row').evaluateAll((rows) =>
    rows.map((row) => {
      const controls = Array.from(
        row.querySelectorAll(
          ':scope .group > button, :scope .group > select, :scope .hover-menu > button, :scope .segmented',
        ),
      )
        // a dialog opened from a toolbar menu is not part of the bar
        .filter((e) => !e.closest('.dialog, .hover-menu-panel'))
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.width > 0);
      const bar = row.getBoundingClientRect();
      return {
        heights: controls.map((r) => r.height),
        centres: controls.map((r) => r.top + r.height / 2),
        overflow: row.scrollWidth - row.clientWidth,
        past: Math.max(...controls.map((r) => r.right)) - bar.right,
        overlap: controls
          .map((r) => r)
          .sort((a, b) => a.left - b.left)
          .some((r, i, all) => i > 0 && r.left < all[i - 1]!.right - 0.5),
      };
    }),
  );

async function expectToolbarFits(page: Page) {
  for (const width of [1024, 1280, 1440, 1600, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const rows = await toolbarRows(page);
    expect(rows).toHaveLength(2);
    for (const [i, row] of rows.entries()) {
      const at = `row ${i + 1} at ${width}`;
      expect(row.heights.length, at).toBeGreaterThan(3);
      expect(spread(row.heights), at).toBeLessThanOrEqual(1);
      expect(spread(row.centres), at).toBeLessThanOrEqual(1);
      expect(row.overflow, at).toBeLessThanOrEqual(0);
      expect(row.past, at).toBeLessThanOrEqual(0.5);
      expect(row.overlap, at).toBe(false);
    }
  }
}

test('the two toolbar rows never wrap or overflow from 1024 px up', async ({ page }) => {
  await openApp(page);
  await expectToolbarFits(page);
  // with the optional controls: the ceiling tool's height and the folded sun controls
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.getByTestId('sky-fold').click();
  await expectToolbarFits(page);
  await tool(page, 'ceiling');
  await expect(page.getByTestId('ceiling-tool-height')).toBeVisible();
  await expectToolbarFits(page);
  // the section height alone
  await page.getByTestId('sky-menu').click();
  await page.getByTestId('sky-unfold').click();
  await expectToolbarFits(page);
});

test('the maker footer is at the bottom', async ({ page }) => {
  await openApp(page);
  await page.getByTestId('object-menu').hover();
  await page.getByTestId('open-library').click();
  await page.getByTestId('maker-open').click();
  await expect(page.getByTestId('maker-view')).toBeVisible();
  const footer = (await page.locator('footer').boundingBox())!;
  const maker = (await page.getByTestId('maker-view').boundingBox())!;
  expect(footer.y + footer.height).toBeCloseTo(page.viewportSize()!.height, 0);
  expect(maker.y + maker.height).toBeLessThanOrEqual(footer.y + 1);
});

test('a dialog has its Close button at the top right', async ({ page }) => {
  await openApp(page);
  for (const [open, id] of [
    ['open-projects', 'projects-dialog'],
    ['open-materials', 'materials-dialog'],
    ['history-log', 'history-log-panel'],
  ] as const) {
    await page.getByTestId(open).click();
    const dialog = page.getByTestId(id);
    const close = dialog.getByRole('button', { name: 'Close', exact: true });
    await expect(close).toHaveCount(1);
    const d = (await dialog.boundingBox())!;
    const c = (await close.boundingBox())!;
    expect(d.x + d.width - (c.x + c.width)).toBeLessThanOrEqual(12);
    expect(c.y - d.y).toBeLessThanOrEqual(12);
    await close.click();
    await expect(dialog).toHaveCount(0);
  }
});

const boxes = async (items: Locator[]) =>
  Promise.all(items.map(async (item) => (await item.boundingBox())!));

test('the lighting menu fields share their left and right edges', async ({ page }) => {
  await openApp(page);
  await openLighting(page);
  const edges = await boxes(
    ['quality', 'site-city', 'site-lat', 'site-lng', 'site-north'].map((id) =>
      page.getByTestId(id),
    ),
  );
  expect(spread(edges.map((b) => b.x))).toBeLessThanOrEqual(1);
  expect(spread(edges.map((b) => b.x + b.width))).toBeLessThanOrEqual(1);
});

test('the phone drawer controls share their left edge', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByTestId('phone-menu').click();
  const drawer = page.getByTestId('phone-drawer');
  // the drawer slides in
  await expect.poll(async () => (await drawer.boundingBox())!.x).toBe(0);
  const [time, date, quality] = ['time-of-day', 'sky-date', 'quality'].map((id) =>
    page.getByTestId(id),
  );
  const edges = await boxes([
    drawer.getByRole('group', { name: 'Mood', exact: true }),
    time!,
    date!,
    drawer.getByRole('group', { name: 'Theme' }),
    quality!,
  ]);
  expect(spread(edges.map((b) => b.x))).toBeLessThanOrEqual(1);
  // the Sun, Moon or Fixed light note after the mood buttons is not cut off
  expect(
    await drawer.locator('.sky-env').evaluate((e) => e.scrollWidth - e.clientWidth),
  ).toBeLessThanOrEqual(0);
  const right = await boxes([time!, date!, quality!]);
  expect(spread(right.map((b) => b.x + b.width))).toBeLessThanOrEqual(1);
});

test('the material link lines up with its select', async ({ page }) => {
  await selectCabinet(page);
  const picker = page.getByTestId('object-panel').locator('.material-picker').first();
  const [select, link] = await boxes([
    picker.locator('select'),
    picker.getByRole('button', { name: 'Manage materials' }),
  ]);
  expect(Math.abs(link!.x - select!.x)).toBeLessThanOrEqual(1);
});
