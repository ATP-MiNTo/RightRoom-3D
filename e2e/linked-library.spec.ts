import { expect, test, type Page } from '@playwright/test';
import { drawStandardRoom, openApp, project, waitSaved } from './helpers';

const legWidths = async (page: Page, mode: 'linked' | 'detached') => {
  const p = await project(page);
  return Object.values(p.objects)
    .filter((o) => o.libraryItemId && o.linkMode === mode)
    .map(
      (o) =>
        p.parts[o.partIds.find((id) => p.parts[id]!.name === 'Leg front-left')!]!.shape.size!.x,
    );
};

async function showLibrary(page: Page) {
  if (!(await page.getByTestId('library-panel').isVisible()))
    await page.getByTestId('open-library').click();
  await expect(page.getByTestId('library-panel')).toBeVisible();
}

async function openProjectNamed(page: Page, name: string) {
  await page.getByTestId('open-projects').click();
  await page.getByTestId(`project-${name}`).getByRole('button', { name: 'Open' }).click();
  await expect(page.getByTestId('open-projects')).toHaveText(name);
}

test('a linked library item placed in two projects updates in both when edited', async ({
  page,
}) => {
  await openApp(page);

  // Project A: a room, a cabinet saved as library item, one linked and one detached copy.
  await drawStandardRoom(page);
  await page.getByTestId('add-cabinet').click();
  await page.getByTestId('library-name').fill('Kitchen cabinet');
  await page.getByTestId('library-save').click();
  await expect
    .poll(async () => Object.values((await project(page)).objects)[0]?.linkMode)
    .toBe('linked');
  await showLibrary(page);
  await page.getByTestId('place-detached-Kitchen cabinet').click();
  await page.getByTestId('place-linked-Kitchen cabinet').click();
  await expect.poll(async () => Object.keys((await project(page)).objects).length).toBe(3);
  expect(await legWidths(page, 'linked')).toEqual([50, 50]);
  expect(await legWidths(page, 'detached')).toEqual([50]);
  await waitSaved(page);

  // Project B: its own room, linked and detached copies from the shared library.
  await page.getByTestId('open-projects').click();
  await page.getByTestId('new-project-name').fill('Project B');
  await page.getByTestId('create-project').click();
  await expect(page.getByTestId('open-projects')).toHaveText('Project B');
  await drawStandardRoom(page);
  await showLibrary(page);
  await page.getByTestId('place-linked-Kitchen cabinet').click();
  await page.getByTestId('place-detached-Kitchen cabinet').click();
  await expect.poll(async () => Object.keys((await project(page)).objects).length).toBe(2);
  expect(await legWidths(page, 'linked')).toEqual([50]);
  await waitSaved(page);

  // Back in A: widen the legs on the selected linked copy and update the item.
  await openProjectNamed(page, 'My home');
  await expect.poll(async () => Object.keys((await project(page)).objects).length).toBe(3);
  const linked = Object.values((await project(page)).objects).filter(
    (o) => o.linkMode === 'linked',
  );
  await page.getByTestId('tool-select').click();
  await page.evaluate((id) => {
    // select through the same store the plan uses
    (
      window as unknown as {
        __RP_TEST__: { getUi: () => { select: (k: string, ids: string[]) => void } };
      }
    ).__RP_TEST__
      .getUi()
      .select('object', [id]);
  }, linked[0]!.id);
  await page.getByTestId('part-row-Leg front-left').click();
  await page.getByTestId('part-w').fill('8');
  await page.getByTestId('part-w').press('Enter');
  await page.getByTestId('library-update').click();
  await expect.poll(() => legWidths(page, 'linked')).toEqual([80, 80]);
  expect(await legWidths(page, 'detached')).toEqual([50]);
  await waitSaved(page);

  // Project B follows when opened; its detached copy keeps its values.
  await openProjectNamed(page, 'Project B');
  await expect.poll(() => legWidths(page, 'linked')).toEqual([80]);
  expect(await legWidths(page, 'detached')).toEqual([50]);
});
