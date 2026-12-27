/* global window, Response */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:http';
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
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const profile = await mkdtemp(path.join(tmpdir(), 'lms-lessons-'));
  app = await electron.launch({
    executablePath,
    args: [path.resolve(import.meta.dirname, '../..'), '--hidden', '--user-data-dir=' + profile],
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
  await win.evaluate((w) => {
    w.webContents.session.protocol.handle('https', () => new Response('Tool'));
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
  server.close();
  await app?.close();
}
