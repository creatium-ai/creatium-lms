import { checkBar } from './bar.mjs';
/* global localStorage */
import assert from 'node:assert/strict';
import { info } from 'node:console';
import process from 'node:process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron as electron, expect as check } from '@playwright/test';
import { executablePath, port, openFixture, siteWindow } from './runtime.mjs';
import {
  checkReminderSettings,
  companyCookie,
  companyPage,
  serveCourses,
  accountList,
} from './settings.mjs';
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
  } else if (request.url === '/account/lms') {
    response.end(accountList(request));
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
        '<h1>Acme</h1><a href="/lesson">Open lesson</a>' +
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
  const win = page.url().startsWith('file:')
    ? await app.browserWindow(page)
    : await siteWindow(app, page);
  const png = await win.evaluate(async (window) => {
    const image = await (
      window.contentView.children[0]?.webContents ?? window.webContents
    ).capturePage();
    return image.toPNG().toString('base64');
  });
  assert.ok(png.length > 0);
  await writeFile(path.join(output, name + '.png'), png, 'base64');
}

async function checkSessions(app) {
  const sample = await openFixture(app, address + '/entry/sample.html');
  await expect(sample.locator('h1')).toHaveText('Welcome to your LMS');
  const remote = await siteWindow(app, sample);
  assert.equal(
    await remote.evaluate((win) => win.contentView.children[0].webContents.session.isPersistent()),
    false,
  );
  await sample.locator('img').evaluate((image) => image.decode());
  await screenshot(sample, '02-sample-lesson');
  info('The desktop app loaded the local Open LMS sample lesson.');
  await sample.close();
  const first = await openFixture(app, address + '/one');
  await checkBar(app, first, address);
  const second = await openFixture(app, address + '/two');
  assert.equal(await second.evaluate(() => localStorage.getItem('test')), null);
  await checkReminderSettings(app, first, second, screenshot);
  await checkToday(app, first, second, screenshot);
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 2);
  for (const bar of app.windows().filter((page) => page.url().endsWith('/bar.html'))) {
    await expect(bar.locator('#switch')).toBeVisible();
  }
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
  const waiting = await app.firstWindow();
  await expect(waiting.locator('h1')).toHaveText('Open this app from your LMS');
  await expect(waiting.locator('input, button')).toHaveCount(0);
  await screenshot(waiting, '01-first-open');
  await checkSessions(app);
  info('Desktop smoke passed for setup, navigation, isolated frames, switching and sessions.');
} finally {
  server.close();
  await app?.close();
}
