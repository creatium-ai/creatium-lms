/* global localStorage, window */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron, expect } from '@playwright/test';
import executablePath from 'electron';
import { newSite } from '../store.mjs';

const profile = await mkdtemp(join(tmpdir(), 'lms-recovery-'));
const server = createServer((request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/html' }).end('<h1>Course list</h1>');
});

async function launch(text, check) {
  await writeFile(join(profile, 'background.json'), text);
  const app = await electron.launch({
    executablePath,
    args: [join(import.meta.dirname, 'profile.mjs'), '--hidden', '--user-data-dir=' + profile],
    timeout: 30000,
  });
  try {
    const launcher = await app.firstWindow({ timeout: 15000 });
    await expect(launcher.getByLabel('LMS address')).toBeVisible();
    await check(app, launcher);
  } finally {
    await app.close();
  }
}

async function open(app, launcher, address) {
  const opened = app.waitForEvent('window', { timeout: 15000 });
  assert.equal(await launcher.evaluate((url) => window.desktop.connect(url), address), null);
  const page = await opened;
  await expect(page.getByRole('heading')).toHaveText('Course list');
  assert.equal(await page.evaluate(() => 'desktop' in window), false);
  return page;
}

try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  await launch('{"sites":[', async (_app, launcher) => {
    assert.deepEqual(await launcher.evaluate(() => window.desktop.addresses()), []);
  });
  const one = newSite(origin + '/one');
  const two = newSite(origin + '/two');
  const sites = [{ ...one, rows: true }, { ...one, address: origin + '/other' }, two];
  await launch(JSON.stringify({ sites }), async (app, launcher) => {
    const saved = await launcher.evaluate(() => window.desktop.addresses());
    assert.deepEqual(
      saved.map((site) => site.address),
      [one.address, two.address],
    );
    const first = await open(app, launcher, one.address);
    await first.evaluate(() => localStorage.setItem('test', 'first'));
    const second = await open(app, launcher, two.address);
    assert.equal(await second.evaluate(() => localStorage.getItem('test')), null);
  });
} finally {
  server.close();
  server.closeAllConnections();
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
