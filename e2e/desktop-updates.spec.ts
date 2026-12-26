import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    updateCalls: string[];
  }
}

test('the browser build has no update pill', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('app-version')).toBeVisible();
  await expect(page.getByTestId('update-pill')).toHaveCount(0);
});

test('the desktop pill offers, downloads and counts down, and Cancel stops it', async ({
  page,
}) => {
  // stands in for the desktop app: what isTauri() and invoke() of @tauri-apps/api look at
  await page.addInitScript(() => {
    const snapshot = (state: string, more: object = {}) => ({
      supported: true,
      installable: true,
      state,
      current: '0.5.1',
      latest: '9.0.0',
      entries: [
        {
          version: '9.0.0',
          date: '2027-01-02',
          groups: [{ title: 'Added', items: ['A new thing.'] }],
        },
      ],
      mode: null,
      progress: null,
      whatsNew: null,
      ...more,
    });
    let reads = -1;
    window.updateCalls = [];
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        invoke: (command: string) => {
          window.updateCalls.push(command);
          if (command === 'update_check') return Promise.resolve(snapshot('available'));
          if (command === 'update_download') {
            reads = 0;
            return Promise.resolve(true);
          }
          if (command !== 'update_state') return Promise.resolve(true);
          if (reads < 0) return Promise.resolve(snapshot('idle', { latest: null, entries: [] }));
          reads += 1;
          return Promise.resolve(
            reads < 3
              ? snapshot('downloading', {
                  mode: 'now',
                  progress: { done: reads * 2_000_000, total: 8_000_000 },
                })
              : snapshot('ready', { mode: 'now' }),
          );
        },
      },
    });
  });
  await page.goto('/');

  // the check at start finds the update and opens the dialog by itself
  const dialog = page.getByRole('dialog', { name: 'Update to v9.0.0' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('A new thing.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  const pill = page.getByTestId('update-pill');
  await expect(pill).toHaveText('Update ready');
  await pill.click();
  await dialog.getByRole('button', { name: 'Update now' }).click();
  await expect(dialog.getByRole('progressbar')).toContainText('Downloading 25%');
  await expect(pill).toContainText('Downloading');

  const countdown = dialog.locator('.update-countdown');
  await expect(countdown).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await countdown.click();
  await expect(countdown).toBeHidden();
  await expect(dialog.getByRole('button', { name: 'Update now' })).toBeVisible();
  // longer than the countdown: nothing installs after a cancel
  await page.waitForTimeout(6000);
  expect(await page.evaluate(() => window.updateCalls)).not.toContain('update_install');
});

test('the desktop app asks in its own dialog to rename and delete a project', async ({ page }) => {
  // the macOS webview answers window.confirm and window.prompt as cancelled, so neither may be used
  await page.addInitScript(() => {
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: { invoke: () => Promise.reject(new Error('no updater')) },
    });
  });
  let native = 0;
  page.on('dialog', (d) => {
    native += 1;
    void d.dismiss();
  });
  await page.goto('/');
  await page.getByTestId('open-projects').click();
  const projects = page.getByTestId('projects-dialog');
  await projects.getByTestId('new-project-name').fill('Cabin');
  await projects.getByTestId('create-project').click();
  await page.getByTestId('open-projects').click();
  await projects.getByTestId('new-project-name').fill('Flat');
  await projects.getByTestId('create-project').click();
  await page.getByTestId('open-projects').click();

  const cabin = projects.getByTestId('project-Cabin');
  await cabin.getByRole('button', { name: 'Rename' }).click();
  const rename = page.getByRole('dialog', { name: 'Project name' });
  await expect(rename.getByRole('textbox')).toBeFocused();
  await rename.getByRole('textbox').fill('Lodge');
  await page.keyboard.press('Enter');
  const lodge = projects.getByTestId('project-Lodge');
  await expect(lodge).toBeVisible();

  const remove = page.getByRole('dialog', { name: 'Delete “Lodge” and its history?' });
  await lodge.getByRole('button', { name: 'Delete' }).click();
  await expect(remove).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(remove).toBeHidden();
  await expect(lodge).toBeVisible();
  await lodge.getByRole('button', { name: 'Delete' }).click();
  await remove.getByRole('button', { name: 'OK' }).click();
  await expect(lodge).toHaveCount(0);
  expect(native).toBe(0);
});
