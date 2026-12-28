/* global window, navigator */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer as createSecureServer } from 'node:https';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron as electron, expect } from '@playwright/test';
import { executablePath, port } from '../../__tests__/runtime.mjs';
import { closeApp, within } from '../../permissions/__tests__/wait.mjs';

const course = '/learner-api/me/courses/one';
const launches = [
  ['/lti/start', 'launch=sample&key=a%2Bb%26c'],
  [course + '/open?lms=demo', ''],
  [course + '/items/two/open', ''],
];
const lesson = `
  <meta name="referrer" content="strict-origin">
  <h1>Lesson</h1>
  ${launches
    .map(
      ([url, body], index) => `
    <form method="post" action="${url}" target="_blank" rel="noopener">
      ${body ? '<input name="launch" value="sample"><input name="key" value="a+b&amp;c">' : ''}
      <button>Start ${index}</button>
    </form>`,
    )
    .join('')}
  <a target="_blank" href="/lti/start">Link</a>
  <script>window.addEventListener('focus', () => fetch('/progress'))</script>`;

// The 303 continues the original HTTP request through Chromium's network service.
const test = createRequire(import.meta.resolve('@playwright/test'));
const playwright = createRequire(test.resolve('playwright'));
const { utils } = playwright('playwright-core/lib/coreBundle');
const tls = utils.generateSelfSignedCertificate();
const plays = [];
const tool = createSecureServer(tls, (request, response) => {
  if (request.url === '/link') {
    return response.writeHead(302, { Location: 'https://tool.test/play' }).end();
  }
  if (request.url === '/file') {
    return response
      .writeHead(200, { 'Content-Disposition': 'attachment; filename="lesson.txt"' })
      .end('Notes');
  }
  if (request.url !== '/play') {
    return response.writeHead(404).end();
  }
  plays.push([request.method, request.headers.host, request.headers.cookie]);
  response
    .writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' })
    .end('<title>Lesson</title><a href="/file" download>Tool</a>');
});

const requests = [];
let reads = 0;
const server = createSecureServer(tls, async (request, response) => {
  if (request.url === '/progress') {
    reads++;
    return response.end();
  }
  if (launches.some(([url]) => request.url === url)) {
    let body = '';
    for await (const chunk of request) {
      body += chunk;
    }
    const { origin, cookie } = request.headers;
    requests.push({ url: request.url, method: request.method, body, origin, cookie });
    if (request.method === 'POST') {
      const location =
        request.url === '/lti/start' ? 'https://tool.test/play' : 'https://link.test/link';
      return response.writeHead(303, { Location: location }).end();
    }
    return response.end('Link');
  }
  response.setHeader('Set-Cookie', 'course=one; HttpOnly; Path=/');
  response.setHeader('Content-Type', 'text/html');
  response.end(lesson);
});

async function capture(child, device) {
  return within(
    device,
    child.evaluate(async (type) => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ [type]: true });
        stream.getTracks().forEach((track) => track.stop());
        return true;
      } catch (error) {
        return error.name;
      }
    }, device),
  );
}

const profile = await mkdtemp(path.join(tmpdir(), 'lms-lessons-'));
let app;
try {
  for (const fixture of [server, tool]) {
    fixture.listen(0, '127.0.0.1');
    await once(fixture, 'listening');
  }
  const origin = 'https://learn.test';
  const rules = ['learn.test', 'link.test', 'tool.test'].map(
    (host) => 'MAP ' + host + ' 127.0.0.1:' + port(host === 'learn.test' ? server : tool),
  );
  app = await electron.launch({
    executablePath,
    args: [
      '--no-proxy-server',
      '--host-resolver-rules=' + rules.join(','),
      '--use-fake-device-for-media-stream',
      '--disable-features=UserMediaCaptureOnFocus',
      path.resolve(import.meta.dirname, '../..'),
      '--hidden',
      '--user-data-dir=' + profile,
    ],
    timeout: 60000,
  });
  const launcher = await app.firstWindow();
  await app.evaluate(
    ({ app, dialog, systemPreferences }, { cert, folder }) => {
      app.on('session-created', (session) => {
        session.setCertificateVerifyProc(({ hostname, certificate }, verify) => {
          const known = ['learn.test', 'link.test', 'tool.test'].includes(hostname);
          verify(known && certificate.data.replace(/\s/g, '') === cert ? 0 : -2);
        });
      });
      const questions = [];
      Object.assign(dialog, {
        questions,
        async showMessageBox(win, question) {
          questions.push([win.getTitle(), question.detail]);
          return { response: question.message.includes('microphone') ? 1 : 0 };
        },
        showSaveDialogSync: (_win, options) => folder + '/' + options.defaultPath,
      });
      if (systemPreferences.askForMediaAccess) {
        systemPreferences.askForMediaAccess = async () => true;
        systemPreferences.getMediaAccessStatus = () => 'granted';
      }
    },
    { cert: tls.cert.replace(/\s/g, ''), folder: profile },
  );
  const address = launcher.getByLabel('LMS address');
  await address.fill(origin + '/lesson');
  const opened = app.waitForEvent('window', { timeout: 20000 });
  await address.press('Enter');
  const page = await opened;
  await expect(address).toHaveValue('');
  const win = await app.browserWindow(page);
  await win.evaluate((w) => {
    // A hidden window does not receive focus from the operating system.
    w.focus = () => w.webContents.executeJavaScript("window.dispatchEvent(new Event('focus'))");
  });
  for (const [index, [url, body]] of launches.entries()) {
    await page.getByText('Start ' + index).click();
    await expect.poll(() => requests.length).toBe(index + 1);
    assert.deepEqual(requests[index], { url, method: 'POST', body, origin, cookie: 'course=one' });
    await expect(page).toHaveURL(origin + '/lesson');
    await expect.poll(() => app.windows().length).toBe(3);
    const child = app.windows().find((p) => p !== launcher && p !== page);
    await expect(child).toHaveURL('https://tool.test/play');
    await expect(child.locator('body')).toHaveText('Tool');
    assert.equal(plays.length, index + 1);
    assert.deepEqual(plays[index], ['GET', 'tool.test', undefined]);
    assert.ok(
      await child.evaluate(
        () =>
          !window.opener && !('desktop' in window || 'require' in window || 'process' in window),
      ),
    );
    const lessonWindow = await app.browserWindow(child);
    assert.equal(await lessonWindow.evaluate((w) => w.getTitle()), 'tool.test');
    if (index === 0) {
      assert.equal(await capture(child, 'audio'), true);
      assert.equal(await capture(child, 'video'), 'NotAllowedError');
      assert.deepEqual(await app.evaluate(({ dialog }) => dialog.questions), [
        ['tool.test', 'https://tool.test'],
        ['tool.test', 'https://tool.test'],
      ]);
      await child.getByText('Tool').click();
      await expect
        .poll(() => readFile(path.join(profile, 'lesson.txt'), 'utf8').catch(() => ''))
        .toBe('Notes');
    }
    if (index === 1) {
      assert.equal(await capture(child, 'audio'), 'NotAllowedError');
      assert.equal(await app.evaluate(({ dialog }) => dialog.questions.length), 2);
    }
    const before = reads;
    await child.close();
    await expect.poll(() => reads).toBeGreaterThan(before);
    await expect(page).toHaveURL(origin + '/lesson');
  }
  await page.getByText('Link').click();
  await expect(page).toHaveURL(origin + '/lti/start');
  assert.equal(requests.at(-1).method, 'GET');
  assert.equal(app.windows().length, 2);
} finally {
  for (const fixture of [server, tool]) {
    fixture.close();
    fixture.closeAllConnections();
  }
  try {
    if (app) {
      await closeApp(app);
    }
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}
