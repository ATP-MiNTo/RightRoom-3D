import { expect, test, type Page } from '@playwright/test';
import { openApp, reloadApp } from './helpers';

const GB = 1024 ** 3;
const DAY = 24 * 60 * 60 * 1000;

/** Replaces navigator.storage's estimate and persisted before the app starts. */
async function fakeStorage(page: Page, usage: number, quota: number) {
  await page.addInitScript(
    ([u, q]) => {
      const storage = navigator.storage;
      Object.defineProperty(storage, 'estimate', {
        configurable: true,
        value: () => Promise.resolve({ usage: u, quota: q }),
      });
      Object.defineProperty(storage, 'persisted', {
        configurable: true,
        value: () => Promise.resolve(true),
      });
    },
    [usage, quota] as const,
  );
}

test('at 85% of the quota a warning shows, can be dismissed, and the Projects dialog shows usage', async ({
  page,
}) => {
  await fakeStorage(page, 0.85 * 4 * GB, 4 * GB);
  await openApp(page);
  const notice = page.getByTestId('storage-notice');
  await expect(notice).toBeVisible();
  await expect(notice).toHaveAttribute('role', 'status');
  await expect(notice).toContainText('Storage is 85% full.');
  // editing goes on underneath: the plan is still usable
  await expect(page.getByTestId('plan')).toBeVisible();
  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);

  await page.getByTestId('open-projects').click();
  const section = page.getByTestId('storage-section');
  await expect(section.getByTestId('storage-usage')).toContainText('Using 3.4 GB of 4.0 GB (85%)');
  await expect(section.getByTestId('storage-usage')).toContainText('Storage is nearly full');
  await expect(section.getByTestId('storage-persisted')).toHaveText('Persistent storage granted.');
  await expect(section.getByTestId('storage-last-backup')).toContainText('No backup yet.');
  await expect(page.getByTestId('backup-notice')).toHaveCount(0);
});

test('no notice shows at normal usage on a fresh browser', async ({ page }) => {
  await fakeStorage(page, 10 * 1024 ** 2, 4 * GB);
  await openApp(page);
  await page.getByTestId('open-projects').click();
  await expect(page.getByTestId('storage-usage')).toHaveText('Using 10.0 MB of 4.0 GB (0.2%)');
  await expect(page.getByTestId('storage-notice')).toHaveCount(0);
  await expect(page.getByTestId('backup-notice')).toHaveCount(0);
  // the first save recorded the reminder's baseline
  const dates = await page.evaluate(() => window.__RP_TEST__.backupDates());
  expect(dates.firstSaveAt).not.toBeNull();
  expect(dates.lastExportAt).toBeNull();
});

test('an old backup brings the reminder, and exporting from it removes it', async ({ page }) => {
  await openApp(page);
  await expect(page.getByTestId('backup-notice')).toHaveCount(0);
  const tenDaysAgo = new Date(Date.now() - 10 * DAY).toISOString();
  await page.evaluate(
    (at) => window.__RP_TEST__.setBackupDates({ lastExportAt: at, firstSaveAt: at }),
    tenDaysAgo,
  );
  const notice = page.getByTestId('backup-notice');
  await expect(notice).toContainText(
    'Your last backup was 10 days ago. Export a .roomplan backup.',
  );

  await notice.getByTestId('backup-notice-export').click();
  await expect(page.getByTestId('projects-dialog')).toBeVisible();
  const downloading = page.waitForEvent('download');
  await page.getByTestId('export-project-My home').click();
  expect((await downloading).suggestedFilename()).toBe('My home.roomplan');
  await expect(notice).toHaveCount(0);
  await expect(page.getByTestId('storage-last-backup')).toContainText('Last backup:');
});

test('Remind me tomorrow hides the reminder across a reload', async ({ page }) => {
  await openApp(page);
  await page.evaluate(
    (at) => window.__RP_TEST__.setBackupDates({ lastExportAt: null, firstSaveAt: at }),
    new Date(Date.now() - 8 * DAY).toISOString(),
  );
  const notice = page.getByTestId('backup-notice');
  await expect(notice).toContainText('No backup yet');
  await notice.getByTestId('backup-notice-snooze').click();
  await expect(notice).toHaveCount(0);
  const until = await page.evaluate(() => Number(localStorage.getItem('rp.backupSnoozeUntil')));
  expect(until).toBeGreaterThan(Date.now());
  await reloadApp(page);
  await expect(page.getByTestId('open-projects')).toBeVisible();
  await expect(page.getByTestId('backup-notice')).toHaveCount(0);
});

test('the phone shows usage as text and no notices', async ({ page }) => {
  await fakeStorage(page, 0.9 * GB, GB);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForFunction(() => !!window.__RP_TEST__ && window.__RP_TEST__.bootstrapped());
  await page.evaluate(
    (at) => window.__RP_TEST__.setBackupDates({ firstSaveAt: at }),
    new Date(Date.now() - 30 * DAY).toISOString(),
  );
  await page.getByTestId('phone-menu').click();
  await expect(page.getByTestId('phone-drawer').getByTestId('storage-usage')).toContainText(
    'Storage: Using 921.6 MB of 1.0 GB (90%).',
  );
  await expect(page.getByTestId('storage-notice')).toHaveCount(0);
  await expect(page.getByTestId('backup-notice')).toHaveCount(0);
});
