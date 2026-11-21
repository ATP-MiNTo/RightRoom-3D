import { expect, test, type Page } from '@playwright/test';
import { drawStandardRoom, openApp, pickObject, project, waitSaved } from './helpers';

async function showLibrary(page: Page) {
  if (!(await page.getByTestId('library-panel').isVisible())) await pickObject(page, 'library');
  await expect(page.getByTestId('library-panel')).toBeVisible();
}

async function openProjectNamed(page: Page, name: string) {
  await page.getByTestId('open-projects').click();
  await page.getByTestId(`project-${name}`).getByRole('button', { name: 'Open' }).click();
  await expect(page.getByTestId('open-projects')).toHaveText(name);
}

const copiesOf = async (page: Page, itemId: string) =>
  Object.values((await project(page)).objects).filter((o) => o.libraryItemId === itemId);

const select = (page: Page, ids: string[]) =>
  page.evaluate((list) => window.__RP_TEST__.getUi().select('object', list), ids);

/** World size (w, h, d) in mm of the union of the rendered objects. */
const sizeOf = (page: Page, ids: string[]) =>
  page.evaluate((list) => {
    const boxes = list.map((id) => window.__RP_TEST__.objectBox(id));
    if (boxes.some((b) => !b)) return null;
    const all = boxes as NonNullable<(typeof boxes)[number]>[];
    const span = (k: 'x' | 'y' | 'z') =>
      Math.max(...all.map((b) => b.max[k])) - Math.min(...all.map((b) => b.min[k]));
    return [span('x'), span('y'), span('z')];
  }, ids);

test('tags, search, rename and delete of a library item placed in two projects', async ({
  page,
}) => {
  page.on('dialog', (d) => void d.accept());
  await openApp(page);

  // Project A: save a cabinet with tags; it gets a drawn thumbnail.
  await drawStandardRoom(page);
  await pickObject(page, 'cabinet');
  await page.getByTestId('library-name').fill('Oak cabinet');
  await page.getByTestId('library-tags').fill('kitchen, oak');
  await page.getByTestId('library-save').click();
  await expect
    .poll(async () => Object.values((await project(page)).objects)[0]?.linkMode)
    .toBe('linked');
  const source = Object.values((await project(page)).objects)[0]!;
  const itemId = source.libraryItemId!;
  await showLibrary(page);
  await expect(page.getByTestId('library-tags-Oak cabinet')).toContainText('kitchen');
  await expect(page.getByTestId('library-thumb-Oak cabinet')).toHaveAttribute(
    'data-state',
    'image',
  );

  // Search by tag and by name, then a miss.
  await page.getByTestId('library-search').fill('KITCHEN');
  await expect(page.getByTestId('library-item-Oak cabinet')).toBeVisible();
  await page.getByTestId('library-search').fill('sofa');
  await expect(page.getByTestId('library-item-Oak cabinet')).toBeHidden();
  await expect(page.getByTestId('library-count')).toHaveText('No items match.');
  await page.getByTestId('library-search').fill('');

  // Rename: the item changes, the placed copy keeps its own name.
  await page.getByTestId('library-meta-Oak cabinet').click();
  await page.getByTestId('library-meta-name').fill('Pantry cabinet');
  await page.getByTestId('library-meta-save').click();
  await expect(page.getByTestId('library-item-Pantry cabinet')).toBeVisible();
  expect((await project(page)).objects[source.id]!.name).toBe('Cabinet');
  await page.getByTestId('place-linked-Pantry cabinet').click();
  await expect.poll(async () => (await copiesOf(page, itemId)).length).toBe(2);
  expect((await copiesOf(page, itemId)).map((o) => o.name).sort()).toEqual([
    'Cabinet',
    'Pantry cabinet',
  ]);
  await waitSaved(page);

  // Project B: a linked copy of the same item.
  await page.getByTestId('open-projects').click();
  await page.getByTestId('new-project-name').fill('Project B');
  await page.getByTestId('create-project').click();
  await expect(page.getByTestId('open-projects')).toHaveText('Project B');
  await drawStandardRoom(page);
  await showLibrary(page);
  await page.getByTestId('place-linked-Pantry cabinet').click();
  await expect.poll(async () => (await copiesOf(page, itemId)).length).toBe(1);
  await waitSaved(page);

  // Back in A: delete the item. A's copies are detached at once and keep their shape.
  await openProjectNamed(page, 'My home');
  await showLibrary(page);
  const partsBefore = Object.keys((await project(page)).parts).length;
  await page.getByTestId('library-delete-Pantry cabinet').click();
  await expect(page.getByTestId('library-item-Pantry cabinet')).toBeHidden();
  await expect.poll(async () => (await copiesOf(page, itemId)).length).toBe(0);
  const objects = Object.values((await project(page)).objects);
  expect(objects.map((o) => o.linkMode)).toEqual(['detached', 'detached']);
  expect(Object.keys((await project(page)).parts)).toHaveLength(partsBefore);
  await waitSaved(page);

  // B was closed during the delete: its copy is detached when it opens.
  await openProjectNamed(page, 'Project B');
  await expect
    .poll(async () => Object.values((await project(page)).objects).map((o) => o.linkMode))
    .toEqual(['detached']);
  expect(await copiesOf(page, itemId)).toHaveLength(0);
});

test('a group saved as one item places as one object of the same size', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await pickObject(page, 'cabinet');
  await pickObject(page, 'box');
  await expect.poll(async () => Object.keys((await project(page)).objects).length).toBe(2);
  const [a, b] = Object.values((await project(page)).objects).map((o) => o.id);
  // turn the box a quarter, so the bake has to turn its parts
  await select(page, [b!]);
  await page.getByTestId('object-swivel').fill('90');
  await page.getByTestId('object-swivel').press('Enter');
  await expect.poll(async () => (await project(page)).objects[b!]!.rotation.y).toBe(90);

  await select(page, [a!, b!]);
  // keys go to the app, not to the swivel field typed in last
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Control+g');
  const groupOf = async () =>
    Object.values((await project(page)).objects).find((o) => o.childObjectIds);
  await expect.poll(groupOf).toBeTruthy();
  const group = await groupOf();
  await select(page, [group!.id]);
  await page.getByTestId('library-name').fill('Cabinet and box');
  await page.getByTestId('library-save').click();
  await showLibrary(page);
  await expect(page.getByTestId('library-item-Cabinet and box')).toBeVisible();
  // the group itself is not linked to the item
  expect((await project(page)).objects[group!.id]!.libraryItemId).toBeUndefined();

  const before = await sizeOf(page, [a!, b!]);
  expect(before).not.toBeNull();
  await page.getByTestId('place-linked-Cabinet and box').click();
  await expect.poll(async () => Object.keys((await project(page)).objects).length).toBe(4);
  const copy = Object.values((await project(page)).objects).find((o) => o.libraryItemId);
  expect(copy!.childObjectIds).toBeUndefined();
  const p = await project(page);
  expect(copy!.partIds).toHaveLength(p.objects[a!]!.partIds.length + p.objects[b!]!.partIds.length);
  await expect
    .poll(() => sizeOf(page, [copy!.id]))
    .toEqual(before!.map((v) => expect.closeTo(v, 1)));
});
