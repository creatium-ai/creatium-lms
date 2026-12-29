/* global window */
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { siteWindow } from '../../__tests__/runtime.mjs';
export async function checkGoogle(app, page, origin) {
  const win = await siteWindow(app, page);
  await app.evaluate(({ dialog }) => {
    dialog.messages = [];
    dialog.showMessageBox = async (_win, options) => {
      dialog.messages.push(options);
      return { response: 0 };
    };
  });
  const labels = ['Direct Google', 'Google provider'];
  // Locate both buttons before Electron cancels the first navigation.
  const buttons = await Promise.all(
    labels.map((name) => page.getByRole('button', { name }).boundingBox()),
  );
  for (const [index, box] of buttons.entries()) {
    assert.ok(box, labels[index]);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(() => app.evaluate(({ dialog }) => dialog.messages.length)).toBe(index + 1);
    await expect
      .poll(() => win.evaluate((w) => w.contentView.children[0].webContents.getURL()))
      .toBe(origin + '/signed-out');
    const heading = await page.evaluate(() => window.document.querySelector('h1')?.innerText);
    assert.equal(heading, 'Sign in');
  }
  const messages = await app.evaluate(({ dialog }) => dialog.messages);
  assert.equal(messages.length, 2);
  for (const options of messages) {
    assert.match(options.message, /Google/);
    assert.match(options.buttons[0], /another/);
  }
}
