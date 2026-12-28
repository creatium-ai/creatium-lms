/* global window, navigator */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { URL, URLSearchParams } from 'node:url';
import { _electron as electron, expect } from '@playwright/test';
import { executablePath, port } from '../../__tests__/runtime.mjs';

const home = `
  <h1>Sign in</h1>
  <form method="post" action="/auth/sign-in">
    <input name="email" value="learner@example.test">
    <button>Code</button><button name="usePassword" value="1">Password</button>
  </form>
  <form action="/auth/sign-in">
    <button name="provider" value="oidc">OIDC</button>
    <button name="provider" value="saml">SAML</button>
    <button name="provider" value="google">Google provider</button>
  </form>
  <form method="post" action="/auth/google"><button>Direct Google</button></form>
  <form method="post" action="/auth/sign-out"><button>Sign out</button></form>
  <a href="/other">Other</a>`;

function redirect(response, url) {
  response.writeHead(303, { Location: url }).end();
}

async function fields(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
  }
  return new URLSearchParams(body);
}

function start(response, form) {
  const password = form.has('usePassword') ? '<input name="lms_use_password" value="1">' : '';
  response.end(`<form method="post" action="${host}/authorize">
    <input name="login_hint" value="${form.get('email')}">
    <input name="state" value="attempt">${password}</form>
    <script>document.forms[0].submit()</script>`);
}

async function callback(request, response, url) {
  const state =
    request.method === 'POST'
      ? (await fields(request)).get('RelayState')
      : url.searchParams.get('state');
  if (state !== 'attempt' || !request.headers.cookie?.includes('attempt=started')) {
    return response.writeHead(400).end();
  }
  redirect(response, origin + '/courses');
}

const lms = createServer(async (request, response) => {
  response.setHeader('Content-Type', 'text/html');
  const url = new URL(request.url, origin);
  if (url.pathname === '/auth/sign-in') {
    response.setHeader('Set-Cookie', 'attempt=started; HttpOnly; Path=/');
    if (request.method === 'POST') {
      return start(response, await fields(request));
    }
    return redirect(response, host + '/authorize?state=attempt&' + url.searchParams);
  }
  if (request.url === '/auth/sign-out' && request.method === 'POST') {
    return redirect(response, host + '/logout');
  }
  if (url.pathname === '/auth/callback') {
    return callback(request, response, url);
  }
  if (url.pathname === '/other') {
    return redirect(response, host + '/other');
  }
  response.end(home);
});

const visits = [];
const provider = createServer(async (request, response) => {
  response.setHeader('Content-Type', 'text/html');
  visits.push(request.url);
  if (request.url === '/logout') {
    return redirect(response, origin + '/signed-out');
  }
  if (request.url === '/finish' && request.headers.cookie?.includes('provider=started')) {
    return redirect(response, origin + '/auth/callback?state=attempt');
  }
  if (request.url === '/file') {
    return response.writeHead(200, { 'Content-Disposition': 'attachment' }).end('Example');
  }
  return authorize(request, response);
});

async function authorize(request, response) {
  const data =
    request.method === 'POST' ? await fields(request) : new URL(request.url, host).searchParams;
  if (data.get('state') !== 'attempt') {
    return response.writeHead(400).end();
  }
  const method = data.get('provider') ?? (data.has('lms_use_password') ? 'password' : 'code');
  if (!data.has('provider') && data.get('login_hint') !== 'learner@example.test') {
    return response.writeHead(400).end();
  }
  response.setHeader('Set-Cookie', 'provider=started; HttpOnly; Path=/');
  const action = method === 'saml' ? origin + '/auth/callback' : '/finish';
  response.end(`<title>Account</title><h1>${method}</h1><a href="/file" download>File</a>
    <form method="post" action="${action}">
      <input name="RelayState" value="attempt"><button>Continue</button>
    </form>`);
}

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + port(server);
}

async function checkFlows(app, page) {
  const win = await app.browserWindow(page);
  const title = await win.evaluate((w) => w.getTitle());
  for (const method of ['Code', 'Password', 'OIDC', 'SAML']) {
    await page.getByText(method, { exact: true }).click();
    await expect(page.locator('h1')).toHaveText(method.toLowerCase());
    assert.equal(await win.evaluate((w) => w.getTitle()), new URL(host).host);
    assert.equal(await page.evaluate(() => 'desktop' in window || 'require' in window), false);
    assert.equal(
      await page.evaluate(
        async () => (await navigator.permissions.query({ name: 'geolocation' })).state,
      ),
      'denied',
    );
    assert.equal(await page.evaluate((url) => window.open(url) === null, origin), true);
    if (method === 'Code') {
      await app.evaluate(({ dialog }) => {
        dialog.showMessageBox = async (_win, options) => {
          dialog.downloadMessage = options.message;
        };
      });
      await win.evaluate((w) => {
        w.webContents.session.once('will-download', (event) => {
          w.downloadCanceled = event.defaultPrevented;
        });
      });
      await page.getByText('File').click();
      await expect.poll(() => win.evaluate((w) => w.downloadCanceled)).toBe(true);
      assert.match(await app.evaluate(({ dialog }) => dialog.downloadMessage), /this LMS/);
    }
    await page.getByText('Continue').click();
    await expect(page).toHaveURL(origin + '/courses');
    assert.equal(await win.evaluate((w) => w.getTitle()), title);
  }
  await page.getByText('Sign out').click();
  await expect(page).toHaveURL(origin + '/signed-out');
  assert.ok(visits.includes('/logout'));
  await page.getByText('Other').click();
  await expect(page).toHaveURL(origin + '/signed-out');
  assert.ok(!visits.includes('/other'));
}

async function checkGoogle(app, page) {
  const win = await app.browserWindow(page);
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
      .poll(() => win.evaluate((w) => w.webContents.getURL()))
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

let app, origin, host;
try {
  origin = await listen(lms);
  host = await listen(provider);
  const profile = await mkdtemp(path.join(tmpdir(), 'lms-auth-'));
  app = await electron.launch({
    executablePath,
    args: [path.resolve(import.meta.dirname, '../..'), '--hidden', '--user-data-dir=' + profile],
    timeout: 60000,
  });
  const launcher = await app.firstWindow();
  const address = launcher.getByLabel('LMS address');
  await address.fill(origin);
  const opened = app.waitForEvent('window', { timeout: 20000 });
  await address.press('Enter');
  const page = await opened;
  await expect(address).toHaveValue('');
  await checkFlows(app, page);
  await checkGoogle(app, page);
} finally {
  lms.close();
  provider.close();
  await app?.close();
}
