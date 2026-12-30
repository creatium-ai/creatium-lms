/* global getComputedStyle */
import assert from 'node:assert/strict';
import { info } from 'node:console';
import { once } from 'node:events';
import { mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron as electron, expect as check } from '@playwright/test';
import { executablePath, openFixture, port } from '../../__tests__/runtime.mjs';

const expect = check.configure({ timeout: 15000 });
const held = [];
// Every request for the home page waits until the test answers it.
const server = createServer((request, response) => {
  if (request.url === '/slow') {
    held.push(response);
  } else {
    response.writeHead(404).end();
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = 'http://127.0.0.1:' + port(server) + '/slow';

async function answer(run) {
  await expect.poll(() => held.length).toBeGreaterThan(0);
  for (const response of held.splice(0)) {
    run(response);
  }
}

const animation = (line) => line.evaluate((node) => getComputedStyle(node).animationName);

async function checkLoading(app) {
  const opening = openFixture(app, address);
  const isBar = (page) => page.url().endsWith('/chrome/bar.html');
  await expect.poll(() => app.windows().some(isBar)).toBe(true);
  const bar = app.windows().find(isBar);
  const line = bar.locator('hr');
  await expect(line).toBeVisible();
  assert.equal(await animation(line), 'waiting');
  await bar.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await animation(line), 'none');
  await expect(line).toBeVisible();

  await answer((response) => response.destroy());
  await expect(bar.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(line).toBeHidden();

  await bar.getByRole('button', { name: 'Try again' }).click();
  await expect(line).toBeVisible();
  await answer((response) =>
    response.writeHead(200, { 'Content-Type': 'text/html' }).end('<h1>Welcome</h1>'),
  );
  await expect(bar.locator('main')).toBeHidden();
  await expect((await opening).locator('h1')).toHaveText('Welcome');
}

let app;
try {
  const profile = await mkdtemp(path.join(tmpdir(), 'your-lms-loading-'));
  app = await electron.launch({
    executablePath,
    args: [path.resolve(import.meta.dirname, '../..'), '--hidden', '--user-data-dir=' + profile],
    timeout: 60000,
  });
  await app.firstWindow();
  await checkLoading(app);
  info('The first page showed a moving line until it loaded, and again after Try again.');
} finally {
  server.closeAllConnections();
  server.close();
  await app?.close();
}
