/* global window */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron as electron, expect } from '@playwright/test';
import executablePath from 'electron';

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
  if (request.url !== '/play') {
    return response.writeHead(404).end();
  }
  plays.push([request.method, request.headers.host, request.headers.cookie]);
  response.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' }).end('Tool');
});

const requests = [];
let reads = 0;
const server = createServer(async (request, response) => {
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
      return response.writeHead(303, { Location: 'https://tool.test/play' }).end();
    }
    return response.end('Link');
  }
  response.setHeader('Set-Cookie', 'course=one; HttpOnly; Path=/');
  response.setHeader('Content-Type', 'text/html');
  response.end(lesson);
});

let app;
try {
  for (const fixture of [server, tool]) {
    fixture.listen(0, '127.0.0.1');
    await once(fixture, 'listening');
  }
  const origin = 'http://127.0.0.1:' + server.address().port;
  const profile = await mkdtemp(path.join(tmpdir(), 'lms-lessons-'));
  app = await electron.launch({
    executablePath,
    args: [
      '--no-proxy-server',
      '--host-resolver-rules=MAP tool.test 127.0.0.1:' + tool.address().port,
      path.resolve(import.meta.dirname, '../..'),
      '--hidden',
      '--user-data-dir=' + profile,
    ],
    timeout: 60000,
  });
  const launcher = await app.firstWindow();
  const address = launcher.getByLabel('LMS address');
  await address.fill(origin + '/lesson');
  const opened = app.waitForEvent('window', { timeout: 20000 });
  await address.press('Enter');
  const page = await opened;
  await expect(address).toHaveValue('');
  const win = await app.browserWindow(page);
  await win.evaluate(
    (w, cert) => {
      w.webContents.session.setCertificateVerifyProc(({ hostname, certificate }, verify) => {
        const matches = hostname === 'tool.test' && certificate.data.replace(/\s/g, '') === cert;
        verify(matches ? 0 : -2);
      });
      // A hidden window does not receive focus from the operating system.
      w.focus = () => w.webContents.executeJavaScript("window.dispatchEvent(new Event('focus'))");
    },
    tls.cert.replace(/\s/g, ''),
  );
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
  await app?.close();
}
