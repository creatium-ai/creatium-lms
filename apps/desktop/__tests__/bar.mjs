/* global window,localStorage */
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { siteWindow } from './runtime.mjs';
async function checkRemote(page, address) {
  await expect(page.frameLocator('iframe').getByText('Embedded lesson')).toBeVisible();
  for (const frame of page.frames()) {
    assert.ok(
      await frame.evaluate(
        () =>
          !(
            'bar' in window ||
            'settingsPane' in window ||
            'desktop' in window ||
            'require' in window ||
            'process' in window
          ),
      ),
    );
  }
  await page.getByText('Open lesson').click();
  await expect(page).toHaveURL(address + '/lesson');
  await page.getByText('Local file').click();
  await page.getByText('Redirect').click();
  await expect(page).toHaveURL(address + '/lesson');
  await page.evaluate(() => {
    localStorage.setItem('test', 'first');
  });
}

export async function checkBar(app, first, address) {
  const bar = app.windows().find((page) => page.url().endsWith('/chrome/bar.html'));
  await expect(bar.locator('#switch')).toBeHidden();
  await expect(bar.locator('#find')).toHaveAccessibleName('Find a course or lesson');
  await expect(bar.locator('#back')).toBeDisabled();
  await expect(bar.locator('#forward')).toBeDisabled();
  await expect(bar.locator('#reload')).toBeEnabled();
  const owner = await siteWindow(app, first);
  assert.ok(
    await owner.evaluate((win) => {
      const child = win.contentView.children[0];
      return child.getBounds().y === 48 && child.webContents.session !== win.webContents.session;
    }),
  );
  await checkRemote(first, address);
  await bar.locator('#back').click();
  await expect(first).toHaveURL(address + '/one');
  await bar.locator('#forward').click();
  await expect(first).toHaveURL(address + '/lesson');
}
