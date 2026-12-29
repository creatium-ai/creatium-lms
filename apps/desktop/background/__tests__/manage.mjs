/* global window */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect } from '@playwright/test';
export async function settings(app, profile, capture) {
  const saved = JSON.parse(await readFile(path.join(profile, 'background.json'), 'utf8'));
  const partition = 'persist:lms-' + saved.sites[0].partition;
  const opened = app.waitForEvent('window');
  await app.evaluate(({ Menu }) => {
    const file = Menu.getApplicationMenu().items.find((entry) => entry.label === 'File');
    file.submenu.items.find((entry) => entry.label === 'Settings…').click();
  });
  const page = await opened;
  await page.getByRole('button', { name: 'Your LMSs' }).click();
  await expect(page.locator('li')).toHaveCount(1);
  await capture(page, 'settings');
  const win = await app.browserWindow(page);
  for (const width of [390, 1440]) {
    await win.evaluate((win, width) => win.setContentSize(width, 560), width);
    if ((await page.evaluate(() => window.innerWidth)) !== width) {
      await page.setViewportSize({ width, height: 560 });
    }
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);
    await capture(page, 'settings-' + width);
  }
  await win.evaluate((win) => win.setContentSize(520, 540));
  if (page.viewportSize()) {
    await page.setViewportSize({ width: 520, height: 540 });
  }
  await removeSite({ page, app, profile, capture, partition });
}
async function removeSite({ page, app, profile, capture, partition }) {
  await page.getByText('Remove', { exact: true }).click();
  await capture(page, 'remove');
  await page.getByText('Remove LMS', { exact: true }).click();
  await expect(page.locator('li')).toHaveCount(0);
  await expect
    .poll(() =>
      app.evaluate(async ({ session }, name) => {
        const cookies = await session.fromPartition(name).cookies.get({ name: 'fictional' });
        return cookies.length;
      }, partition),
    )
    .toBe(0);
  const cleared = JSON.parse(await readFile(path.join(profile, 'background.json'), 'utf8'));
  assert.deepEqual(cleared.sites, []);
  await capture(page, 'empty');
}
