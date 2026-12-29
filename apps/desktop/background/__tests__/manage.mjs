/* global window */
import { expect } from '@playwright/test';
export async function settings(app, _profile, capture) {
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
  await expect(page.locator('.remove')).toBeHidden();
}
