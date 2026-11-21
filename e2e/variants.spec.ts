import { expect, test, type Page } from '@playwright/test';
import {
  clickAt,
  drawStandardRoom,
  openApp,
  pickObject,
  project,
  reloadApp,
  tool,
  waitSaved,
} from './helpers';

const view = (page: Page) => page.evaluate(() => window.__RP_TEST__.variantView());

/** Selects the standard room by clicking a free spot near its top left corner. */
async function selectRoom(page: Page) {
  await tool(page, 'select');
  await clickAt(page, 1400, 1400);
  await expect(page.getByTestId('room-panel')).toBeVisible();
}

/** The id of the one object of this design. */
async function objectOf(page: Page, variantId: string): Promise<string> {
  const p = await project(page);
  const ids = Object.values(p.objects)
    .filter((o) => o.variantId === variantId)
    .map((o) => o.id);
  expect(ids).toHaveLength(1);
  return ids[0]!;
}

test('a bedroom keeps two designs; compare at 50% shows both, and the designs survive a reload', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await selectRoom(page);
  await page.getByTestId('room-name').fill('Bedroom');
  await page.getByTestId('room-name').press('Enter');
  await expect(page.getByTestId('variant-select').locator('option')).toHaveText(['Design A']);
  await expect(page.getByTestId('compare-with')).toHaveValue('');

  // Design A: a bed
  await pickObject(page, 'cabinet');
  const roomId = Object.keys((await project(page)).rooms)[0]!;
  const designA = (await project(page)).rooms[roomId]!.activeVariantId;
  const bed = await objectOf(page, designA);

  // Design B: an empty design, then a different object
  await selectRoom(page);
  await page.getByTestId('variant-add').click();
  await expect(page.getByTestId('variant-select').locator('option')).toHaveText([
    'Design A',
    'Design B',
  ]);
  const designB = (await project(page)).rooms[roomId]!.activeVariantId;
  expect(designB).not.toBe(designA);
  await expect.poll(async () => (await view(page)).planObjects).toEqual([]);
  await pickObject(page, 'box');
  const desk = await objectOf(page, designB);

  // only Design B shows, in the plan and in 3D
  await expect.poll(async () => (await view(page)).planObjects).toEqual([desk]);
  await expect.poll(async () => (await view(page)).sceneObjects).toEqual([desk]);
  await expect(page.getByTestId(`object-${bed}`)).toHaveCount(0);

  // switching back shows only the bed
  await selectRoom(page);
  await page.getByTestId('variant-select').selectOption(designA);
  await expect.poll(async () => (await view(page)).planObjects).toEqual([bed]);
  await expect.poll(async () => (await view(page)).sceneObjects).toEqual([bed]);

  // compare with Design B at the default 50%: both sets at once, the ghost see-through
  await page.getByTestId('compare-with').selectOption(designB);
  await expect(page.getByTestId('compare-opacity')).toHaveValue('50');
  await expect
    .poll(async () => {
      const v = await view(page);
      return {
        plan: v.planObjects,
        planGhosts: v.planGhosts,
        scene: v.sceneObjects,
        ghosts: v.sceneGhosts.map((g) => g.id),
      };
    })
    .toEqual({
      plan: [bed],
      planGhosts: [{ kind: 'object', id: desk, opacity: 0.5 }],
      scene: [bed],
      ghosts: [desk],
    });
  const ghost = (await view(page)).sceneGhosts[0]!;
  expect(ghost.materials.length).toBeGreaterThan(0);
  for (const m of ghost.materials) {
    expect(m).toEqual({ opacity: 0.5, transparent: true, depthWrite: false });
  }
  expect(ghost.castShadow).toBe(false);
  // the ghost is not a plan target
  await expect(page.getByTestId(`ghost-object-${desk}`)).toHaveCSS('pointer-events', 'none');
  await expect(page.getByTestId(`object-${desk}`)).toHaveCount(0);

  // the slider changes the ghost's opacity only, and makes no history entry
  const entries = (await page.evaluate(() => window.__RP_TEST__.getHistoryLabels())).length;
  await page.getByTestId('compare-opacity').fill('20');
  await expect.poll(async () => (await view(page)).ghostMaterialOpacities).toEqual([0.2]);
  await expect.poll(async () => (await view(page)).planGhosts[0]?.opacity).toBe(0.2);
  expect((await page.evaluate(() => window.__RP_TEST__.getHistoryLabels())).length).toBe(entries);

  // designs persist across a reload; compare mode does not
  await waitSaved(page);
  await page.evaluate(() => window.__RP_TEST__.flushSave());
  await reloadApp(page);
  const after = await project(page);
  expect(after.rooms[roomId]!.variantIds).toEqual([designA, designB]);
  expect(after.rooms[roomId]!.activeVariantId).toBe(designA);
  expect(after.variants[designB]!.name).toBe('Design B');
  expect(after.objects[bed]!.variantId).toBe(designA);
  expect(after.objects[desk]!.variantId).toBe(designB);
  const v = await view(page);
  expect(v.compare).toEqual({});
  expect(v.opacity).toBe(50);
  expect(v.planGhosts).toEqual([]);
  await expect.poll(async () => (await view(page)).planObjects).toEqual([bed]);
  await selectRoom(page);
  await expect(page.getByTestId('compare-with')).toHaveValue('');
});

test('switching designs clears a selection that is no longer shown, and undo switches back', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await pickObject(page, 'box');
  const roomId = Object.keys((await project(page)).rooms)[0]!;
  const designA = (await project(page)).rooms[roomId]!.activeVariantId;
  const box = await objectOf(page, designA);
  await expect
    .poll(() => page.evaluate(() => window.__RP_TEST__.getUi().selection.ids))
    .toEqual([box]);
  await selectRoom(page);
  await page.getByTestId('variant-add').click();
  await page.getByTestId('variant-select').selectOption(designA);
  await page.getByTestId(`object-${box}`).click();
  await expect
    .poll(() => page.evaluate(() => window.__RP_TEST__.getUi().selection.ids))
    .toEqual([box]);
  // Ctrl+Z undoes the switch to Design A: the box is hidden and no longer selected
  await page.mouse.move(800, 50);
  await page.keyboard.press('Control+z');
  await expect
    .poll(async () => (await project(page)).rooms[roomId]!.activeVariantId)
    .not.toBe(designA);
  await expect
    .poll(() => page.evaluate(() => window.__RP_TEST__.getUi().selection.kind))
    .toBe('none');
  await expect(page.getByTestId(`object-${box}`)).toHaveCount(0);
});
