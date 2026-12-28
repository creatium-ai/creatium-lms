/* global document, window, localStorage, Event */
import assert from 'node:assert/strict';
import { info } from 'node:console';
import process from 'node:process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron as electron, expect as check } from '@playwright/test';
import { executablePath, port } from './runtime.mjs';
import { checkReminderSettings, companyCookie, companyPage, serveCourses } from './settings.mjs';
import { checkToday } from './today.mjs';

const output = process.env.DESKTOP_EVIDENCE;
const expect = check.configure({ timeout: 15000 });
const entry = path.resolve(import.meta.dirname, '../../web/public/entry');
const lesson = await readFile(path.join(entry, 'sample.html'));
const picture = await readFile(path.join(entry, 'sample.webp'));
const profile = await mkdtemp(path.join(tmpdir(), 'your-lms-test-'));
const server = createServer((request, response) => {
  response.setHeader('Content-Type', 'text/html');
  if (request.url.startsWith('/learner-api/me/courses?')) {
    serveCourses(request, response);
  } else if (request.url === '/entry/sample.html') {
    response.end(lesson);
  } else if (request.url === '/entry/sample.webp') {
    response.setHeader('Content-Type', 'image/webp');
    response.end(picture);
  } else if (request.url === '/elsewhere') {
    response.writeHead(302, { Location: 'https://example.invalid/' }).end();
  } else if (request.url === '/missing') {
    response.writeHead(404).end('Site not found');
  } else if (request.url === '/embed') {
    response.end('<p>Embedded lesson</p>');
  } else {
    if (['/one', '/two'].includes(request.url)) {
      response.setHeader('Set-Cookie', [
        'fictional=' + request.url.slice(1) + '; HttpOnly; SameSite=Lax; Path=/',
        companyCookie,
      ]);
    }
    const title = request.url === '/one' ? '<title>Courses &middot; Art school</title>' : '';
    response.end(
      title +
        companyPage +
        '<h1>Northwind Learning</h1><a href="/lesson">Open lesson</a>' +
        '<a href="/elsewhere">Redirect</a><a href="file:///fake">Local file</a>' +
        '<iframe src="/embed"></iframe>',
    );
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = 'http://127.0.0.1:' + port(server);

async function screenshot(page, name) {
  if (!output) {
    return;
  }
  await mkdir(output, { recursive: true });
  const win = await app.browserWindow(page);
  const png = await win.evaluate(async (window) => {
    const image = await window.webContents.capturePage();
    return image.toPNG().toString('base64');
  });
  assert.ok(png.length > 0);
  await writeFile(path.join(output, name + '.png'), png, 'base64');
}

async function checkLauncher(page) {
  await expect(page.getByRole('heading', { name: 'Open your LMS' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  assert.ok(await page.evaluate(() => document.fonts.check('16px Inter')));
  await screenshot(page, '01-first-open');
  const help = page.getByRole('button', { name: 'Where do I find this?' });
  await help.click();
  await expect(page.locator('#help-text')).toBeVisible();
  await help.click();
}

async function checkErrors(page) {
  const input = page.getByLabel('LMS address');
  for (const value of ['http://learn.example.org', address + '/missing', address + '/elsewhere']) {
    await input.fill(value);
    await input.press('Enter');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('alert')).not.toBeEmpty();
  }
}

async function openSite(app, page, value, heading = 'Northwind Learning') {
  const input = page.getByLabel('LMS address');
  await input.fill(value);
  const opened = app.waitForEvent('window', { timeout: 25000 });
  await input.press('Enter');
  const win = await opened;
  await expect(win.getByRole('heading', { level: 1 })).toHaveText(heading);
  await expect(input).toHaveValue('');
  return win;
}

async function checkRemote(page) {
  await expect(page.frameLocator('iframe').getByText('Embedded lesson')).toBeVisible();
  for (const frame of page.frames()) {
    assert.ok(
      await frame.evaluate(
        () => !('desktop' in window || 'require' in window || 'process' in window),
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

async function checkSessions(app, launcher) {
  const sample = await openSite(
    app,
    launcher,
    address + '/entry/sample.html',
    'Welcome to your LMS',
  );
  const remote = await app.browserWindow(sample);
  assert.equal(await remote.evaluate((win) => win.webContents.session.isPersistent()), false);
  await sample.locator('img').evaluate((image) => image.decode());
  await screenshot(sample, '02-sample-lesson');
  info('The desktop app loaded the local Open LMS sample lesson.');
  await sample.close();
  const first = await openSite(app, launcher, address + '/one');
  await checkRemote(first);
  const second = await openSite(app, launcher, address + '/two');
  assert.equal(await second.evaluate(() => localStorage.getItem('test')), null);
  await checkReminderSettings(app, first, second, screenshot);
  await checkToday(app, first, second, screenshot);
  await launcher.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(launcher.locator('li')).toHaveCount(2);
  await launcher.getByRole('button', { name: /Art school/ }).click();
  await expect(launcher.getByRole('button', { name: 'Continue' })).toBeEnabled();
  assert.equal(app.windows().length, 3);
  assert.equal(await first.evaluate(() => localStorage.getItem('test')), 'first');
  await second.close();
  await first.close();
}

let app;
try {
  app = await electron.launch({
    executablePath,
    args: [path.resolve(import.meta.dirname, '..'), '--hidden', '--user-data-dir=' + profile],
    timeout: 60000,
  });
  const launcher = await app.firstWindow();
  launcher.setDefaultTimeout(20000);
  await checkLauncher(launcher);
  await checkSessions(app, launcher);
  await checkErrors(launcher);
  info(
    'Desktop smoke passed: launcher, errors, navigation, isolated frames, switching and sessions.',
  );
} finally {
  server.close();
  await app?.close();
}
