import { pageOf } from '../chrome/page.mjs';
// Exercise the installed Test binary without opening a debugging port or accepting
// an external site, script, path or credential from the command line.
import assert from 'node:assert/strict';
import console from 'node:console';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { setTimeout } from 'node:timers';
import { app, BrowserWindow } from 'electron';
import { sampleProfile } from './profile.mjs';

sampleProfile(app);

const folder = join(import.meta.dirname, '../../web/public/entry');
const lesson = await readFile(join(folder, 'sample.html'));
const image = await readFile(join(folder, 'sample.webp'));
const server = createServer((req, res) => {
  if (req.url === '/entry/sample.webp') {
    res.writeHead(200, { 'Content-Type': 'image/webp' }).end(image);
  } else if (req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html' }).end(lesson);
  } else {
    res.writeHead(404).end();
  }
});
app.once('will-quit', () => {
  server.close();
  server.closeAllConnections();
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');

// Portable launchers do not forward stderr. Keep each failure identifiable by exit code.
let step = 10;
async function verify() {
  const [, launcher] = await once(app, 'browser-window-created');
  const page = launcher.webContents;
  await once(page, 'did-finish-load');
  const listener = server.address();
  assert.ok(listener && typeof listener !== 'string');
  const address = 'http://127.0.0.1:' + listener.port + '/';
  // An error document can still have a preload. Check the actual launcher.
  step = 17;
  const ready = await page.executeJavaScript(`
    document.querySelector('h1')?.textContent === 'Open your LMS' &&
    document.querySelector('input')?.offsetWidth > 0 &&
    document.getElementById('open')?.offsetWidth > 0 &&
    document.styleSheets.length > 0
  `);
  assert.equal(ready, true);
  step = 15;
  assert.equal(await page.executeJavaScript('typeof window.desktop'), 'object');
  step = 11;
  const error = await page.executeJavaScript(
    'window.desktop.connect(' + JSON.stringify(address) + ')',
  );
  step = 12;
  assert.equal(error, null);
  const site = BrowserWindow.getAllWindows().find((w) => pageOf(w).getURL() === address);
  step = 13;
  assert.ok(site);
  assert.notEqual(pageOf(site).session, page.session);
  step = 14;
  assert.equal(
    await pageOf(site).executeJavaScript(
      "document.querySelector('h1').textContent === 'Welcome to your LMS' && document.images[0].naturalWidth > 0 && typeof require === 'undefined' && !window.desktop",
    ),
    true,
  );
  app.quit();
}

setTimeout(() => app.exit(2), 45000).unref();
verify().catch((error) => {
  console.error(error);
  app.exit(error.message.includes('Only the site selector') ? 16 : step);
});
