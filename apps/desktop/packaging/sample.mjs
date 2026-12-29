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
import { app } from 'electron';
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
const listener = server.address();
assert.ok(listener && typeof listener !== 'string');
export const address = 'http://127.0.0.1:' + listener.port + '/';
let step = 10;
async function verify() {
  const [, site] = await once(app, 'browser-window-created');
  const bar = site.webContents;
  await once(bar, 'did-finish-load');
  step = 11;
  const remote = pageOf(site);
  assert.notEqual(remote.session, bar.session);
  const loaded = once(remote, 'did-finish-load');
  assert.equal(
    await bar.executeJavaScript(
      "typeof window.bar === 'object' && !!document.querySelector('#find') && !!document.styleSheets.length",
    ),
    true,
  );
  await loaded;
  assert.equal(remote.getURL(), address);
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
  app.exit(step);
});
