import { expect, test, type Page } from '@playwright/test';
import { drawStandardRoom, openApp, pickObject, project, reloadApp, waitSaved } from './helpers';

const history = (page: Page) => page.evaluate(() => window.__RP_TEST__.getHistory());
const labels = (page: Page) => page.evaluate(() => window.__RP_TEST__.getHistoryLabels());

async function setField(page: Page, testId: string, value: string) {
  const field = page.getByTestId(testId);
  await field.fill(value);
  await field.press('Enter');
  await expect(field).toHaveValue(value);
}

const sofaWidth = async (page: Page) => {
  const p = await project(page);
  const sofa = Object.values(p.objects).find((o) => o.name === 'Sofa')!;
  return Math.max(...sofa.partIds.map((id) => p.parts[id]!.shape.size!.x));
};

// The objects have no colour field (colour comes from a material), so the PRD row
// "Sofa · Color (#ffffff → #006994)" is checked on the closest object field, the width.
test('the history log reverts one change and restores to a point, both undoable', async ({
  page,
}) => {
  await openApp(page);
  await drawStandardRoom(page);
  await pickObject(page, 'box');
  await setField(page, 'object-name', 'Sofa');
  await setField(page, 'object-w', '180');
  await setField(page, 'object-w', '200');
  const { cursor: top } = await history(page);
  const renamed = top - 2;

  await page.getByTestId('history-log').click();
  const panel = page.getByTestId('history-log-panel');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('history-log-day').first()).toHaveText('Today');
  const newest = page.getByTestId(`history-log-row-${top}`);
  await expect(newest.locator('.history-text')).toHaveText('Sofa · Width (180 cm → 200 cm)');
  await expect(newest.locator('time')).toHaveText(/^\d{2}[:.]\d{2}$/);

  // the first resize is blocked by the second, and says so
  const blocked = page.getByTestId(`history-revert-${top - 1}`);
  await expect(blocked).toBeDisabled();
  await expect(blocked).toHaveAttribute(
    'title',
    'Blocked by a later change: Sofa · Width (180 cm → 200 cm)',
  );

  await page.getByTestId(`history-revert-${top}`).click();
  await expect(page.getByTestId('object-w')).toHaveValue('180');
  expect(await sofaWidth(page)).toBe(1800);
  await expect.poll(() => history(page)).toEqual({ cursor: top + 1, lastSeq: top + 1 });
  expect((await labels(page)).at(-1)!.label).toBe('Revert: Resize object');
  await expect(page.getByTestId(`history-log-row-${top + 1}`)).toContainText(
    'Sofa · Width (200 cm → 180 cm)',
  );

  // Restore brings the whole project back to just after the rename
  await page.getByTestId(`history-restore-${renamed}`).click();
  await expect(page.getByTestId('object-w')).toHaveValue('60');
  await expect.poll(() => history(page)).toEqual({ cursor: top + 2, lastSeq: top + 2 });
  expect((await labels(page)).at(-1)!.label).toBe('Restore to: Rename object');

  // both are normal entries: undo steps back through them
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('object-w')).toHaveValue('180');
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('object-w')).toHaveValue('200');

  await page.getByTestId('history-log-close').click();
  await expect(panel).toBeHidden();

  // the log and its new entries survive a reload
  await page.getByTestId('redo').click();
  await expect(page.getByTestId('object-w')).toHaveValue('180');
  await waitSaved(page);
  await reloadApp(page);
  expect(await sofaWidth(page)).toBe(1800);
  await page.getByTestId('history-log').click();
  await expect(page.getByTestId(`history-log-row-${top + 1}`)).toContainText('Sofa · Width');
  await expect(page.getByTestId(`history-log-row-${top + 2}`)).toHaveAttribute('data-redo', 'true');
});
