/* global window,document */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { info } from 'node:console';
import { _electron as electron, expect } from '@playwright/test';
import executablePath from 'electron';
import { openTool, companyPage } from '../../__tests__/settings.mjs';

const profile = await mkdtemp(path.join(tmpdir(), 'lms-calendar-'));
const output = process.env.DESKTOP_EVIDENCE;
let since = null;
let writes = 0;
let signedOut = false;
const server = createServer((request, response) => {
  if (!request.url.startsWith('/learner-api/me/calendar-link?lms=')) {
    return response
      .writeHead(200, { 'Content-Type': 'text/html' })
      .end(companyPage + '<h1>Courses</h1>');
  }
  if (signedOut) {
    return response.writeHead(401).end();
  }
  if (request.headers['sec-fetch-site'] !== 'same-origin') {
    return response.writeHead(403).end();
  }
  response.setHeader('Content-Type', 'application/json');
  if (request.method === 'GET') {
    return response.end(JSON.stringify({ since }));
  }
  let body = '';
  request.on('data', (chunk) => {
    body += chunk;
  });
  request.on('end', () => {
    assert.deepEqual(JSON.parse(body), { replaces: since });
    writes++;
    since = new Date().toISOString();
    const url =
      'http://127.0.0.1:' +
      server.address().port +
      '/learner-api/calendar/' +
      'x'.repeat(43) +
      '.ics';
    response.end(JSON.stringify({ since, url }));
  });
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');

async function capture(page, name) {
  if (!output) {
    return;
  }
  await mkdir(output, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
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
let app;
try {
  app = await electron.launch({
    executablePath,
    args: [path.resolve(import.meta.dirname, '../..'), '--hidden', '--user-data-dir=' + profile],
  });
  const launcher = await app.firstWindow();
  const address = launcher.getByLabel('LMS address');
  await address.fill('http://127.0.0.1:' + server.address().port);
  const opened = app.waitForEvent('window');
  await address.press('Enter');
  const site = await opened;
  await expect(site.locator('h1')).toBeVisible();
  await expect(address).toHaveValue('');
  assert.ok(await site.evaluate(() => !('calendar' in window || 'require' in window)));
  const file = path.join(profile, 'Learning time.ics');
  await app.evaluate(({ dialog, shell, clipboard }, file) => {
    dialog.showSaveDialog = async () => ({ filePath: file, canceled: false });
    shell.openPath = async (value) => (value === file ? '' : 'unexpected');
    clipboard.writeText = () => {};
  }, file);
  const page = await openTool(app, site, 'calendar');
  await expect(page.getByText('Download calendar event')).toBeVisible();
  await page.locator('#day').fill('2027-01-04');
  await capture(page, 'calendar');
  await page.locator('#weeks').selectOption('12');
  await page.getByText('Download calendar event').click();
  await expect(page.locator('#saved')).toContainText('Add the event');
  const event = await readFile(file, 'utf8');
  assert.match(event, /20270104T090000/);
  assert.match(event, /20270104T093000/);
  assert.match(event, /COUNT=12/);
  await page.reload();
  await page.locator('#day').fill('2027-01-04');
  await page.emulateMedia({ colorScheme: 'dark' });
  await capture(page, 'calendar-dark');
  const win = await app.browserWindow(page);
  await win.evaluate((w) => w.setContentSize(390, 820));
  await page.emulateMedia({ colorScheme: 'light' });
  await capture(page, 'calendar-small');
  const providers = page.locator('[data-provider]');
  await providers.first().click();
  const action = page.locator('#action');
  await expect(action).toHaveText('Make a private link');
  await action.click();
  await expect(action).toHaveText('Copy private link');
  await action.click();
  await expect(page.locator('#message')).toContainText('Link copied');
  await expect(page.locator('body')).not.toContainText('/learner-api/');
  await capture(page, 'subscription');
  for (const index of [1, 2]) {
    await page.locator('#cancel').click();
    await providers.nth(index).click();
    await expect(action).toHaveText('Copy private link');
    await expect(page.locator('#steps')).toContainText(index === 1 ? 'Outlook' : 'Mac');
  }
  await page.locator('#renew').click();
  await expect(action).toHaveText('Replace link');
  assert.equal(writes, 1);
  await action.click();
  await expect(action).toHaveText('Copy private link');
  assert.equal(writes, 2);
  signedOut = true;
  await action.click();
  await expect(page.locator('#message')).toContainText('Sign in');
  info(
    'Calendar passed: provider choices, link lifecycle, sign-out and local file handoff with stubbed OS actions.',
  );
} finally {
  server.close();
  await app?.close();
}
