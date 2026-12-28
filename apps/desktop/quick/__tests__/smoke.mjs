/* global window,document */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { info } from 'node:console';
import { _electron as electron, expect } from '@playwright/test';
import { executablePath, port } from '../../__tests__/runtime.mjs';
import { openTool } from '../../__tests__/settings.mjs';
import { fixture, other } from './fixture.mjs';

const state = {};
const server = fixture(state);
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const profile = await mkdtemp(path.join(tmpdir(), 'quick-'));
const output = process.env.DESKTOP_EVIDENCE;

async function capture(page, name) {
  if (!output) {
    return;
  }
  await mkdir(output, { recursive: true });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, (i) => i.decode()));
  });
  const win = await app.browserWindow(page);
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)),
      ),
  );
  const png = await win.evaluate(async (w) => {
    const image = await w.webContents.capturePage();
    return image.toPNG().toString('base64');
  });
  assert.ok(png.length > 0);
  await writeFile(path.join(output, name + '.png'), png, 'base64');
}

async function reopen(app) {
  await app.evaluate(({ Menu }) => {
    const item = Menu.getApplicationMenu().getMenuItemById('quick-open');
    item.click();
  });
}
let app;
try {
  app = await electron.launch({
    executablePath,
    args: [path.resolve(import.meta.dirname, '../..'), '--hidden', '--user-data-dir=' + profile],
  });
  const launcher = await app.firstWindow();
  const address = launcher.getByLabel('LMS address');
  await address.fill('http://127.0.0.1:' + port(server));
  const opened = app.waitForEvent('window');
  await address.press('Enter');
  const site = await opened;
  await expect(site.locator('h1')).toBeVisible();
  await expect(address).toHaveValue('');
  assert.ok(
    await site.evaluate(() => !('quick' in window || 'binding' in window || 'require' in window)),
  );
  const page = await openTool(app, site, 'quick-open');
  const input = page.getByRole('combobox');
  await expect(page.getByRole('option').first()).toContainText('Continue');
  await input.fill('Safety');
  const options = page.getByRole('option');
  await expect(options).toHaveCount(3);
  await capture(page, 'quick');
  await input.press('ArrowUp');
  await expect(options.last()).toHaveAttribute('aria-selected', 'true');
  await page.emulateMedia({ colorScheme: 'dark' });
  await capture(page, 'quick-dark');
  const win = await app.browserWindow(page);
  await win.evaluate((w) => {
    w.setResizable(true);
    w.setSize(390, 360);
  });
  // A native window can round by one CSS pixel on a scaled display.
  const difference = () => page.evaluate(() => Math.abs(window.innerWidth - 390));
  await expect.poll(difference).toBeLessThanOrEqual(1);
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth));
  await capture(page, 'quick-small');
  await input.press('Enter');
  await expect(site).toHaveURL(new RegExp('/items/' + other + '$'));
  await expect(site.locator('h1')).toHaveText('Working safely');
  state.signedOut = true;
  await reopen(app);
  await expect(options).toContainText(['Sign in']);
  await capture(page, 'signed-out');
  state.offline = true;
  await input.fill('offline');
  await expect(options).toContainText(['Offline · Try again']);
  await capture(page, 'offline');
  await input.press('Escape');
  await expect(options).toHaveCount(0);
  state.offline = false;
  state.signedOut = false;
  await address.fill('http://127.0.0.1:' + port(server) + '/other');
  const secondOpened = app.waitForEvent('window');
  await address.press('Enter');
  const second = await secondOpened;
  await expect(address).toHaveValue('');
  await second.evaluate(() => {
    document.title = 'Courses · Second school';
    window.localStorage.clear();
  });
  await reopen(app);
  await expect(page.locator('#name')).toHaveText('Second school');
  await expect(options).toContainText(['Sign in']);
  await second.close();
  await expect(options).toHaveCount(0);
  await reopen(app);
  await expect(options.first()).toContainText('Continue');
  await win.evaluate((w) => w.emit('blur'));
  await expect(options).toHaveCount(0);
  const settings = await openTool(app, site, 'shortcut-settings');
  await expect(settings.locator('#enabled')).toBeChecked();
  await settings.locator('#enabled').uncheck();
  await expect(settings.locator('#key')).toBeDisabled();
  await capture(settings, 'shortcut-settings');
  await settings.getByText('Save changes').click();
  info('Quick open passed: search, navigation, sign out, offline, settings.');
} finally {
  server.close();
  await app?.close();
}
