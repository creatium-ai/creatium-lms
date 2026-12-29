import assert from 'node:assert/strict';
import electron from 'electron';

// Outside Electron, the package exports the binary path for Playwright.
assert.equal(typeof electron, 'string');
export const executablePath = String(electron);

/** @param {import('node:net').Server} server */
export function port(server) {
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return address.port;
}

// Playwright reports both the local title bar and its isolated WebContentsView.
export function nextSite(app, timeout = 25000) {
  return app.waitForEvent('window', {
    timeout,
    predicate: async (page) => {
      await page.waitForURL(/^(file|https?):/, { timeout, waitUntil: 'commit' });
      return /^https?:/.test(page.url());
    },
  });
}

export async function siteWindow(app, page) {
  const session = await page.context().newCDPSession(page);
  const { targetInfo } = await session.send('Target.getTargetInfo');
  await session.detach();
  return app.evaluateHandle(({ BrowserWindow, webContents }, targetId) => {
    const remote = webContents.fromDevToolsTargetId(targetId);
    const win = BrowserWindow.getAllWindows().find((w) =>
      w.contentView.children.some((view) => view.webContents === remote),
    );
    if (!win) {
      throw new Error('Missing LMS view');
    }
    return win;
  }, targetInfo.targetId);
}

/* global URL */
// Simulate the OS delivering a setup link, accepting only this fixture's prompt.
export async function openFixture(app, address) {
  const opened = nextSite(app);
  await app.evaluate(({ app, dialog }, home) => {
    const original = dialog.showMessageBox;
    Object.assign(dialog, {
      showMessageBox: async (options) => {
        dialog.showMessageBox = original;
        return { response: options.detail.endsWith('\n\n' + new URL(home).href) ? 1 : 0 };
      },
    });
    app.emit(
      'second-instance',
      {},
      ['app', 'yourlms://setup?site=' + encodeURIComponent(home)],
      '',
      {},
    );
  }, address);
  const page = await opened;
  await page.waitForLoadState();
  return page;
}
