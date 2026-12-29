/* global window, document, URL, fetch */
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron as electron, expect } from '@playwright/test';
import { executablePath, port, nextSite, siteWindow } from '../../__tests__/runtime.mjs';

const zip = Buffer.concat([Buffer.from([80, 75, 5, 6]), Buffer.alloc(18)]);
const calendar = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n';

async function save(name) {
  const file = await (await fetch('/' + name)).blob();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
}

const other = createServer((_request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/html' }).end(`
    <button onclick="save('other.csv')">Other file</button>
    <script>${save}</script>`);
});

const lms = createServer((request, response) => {
  if (request.url === '/example.csv') {
    return response.writeHead(200, { 'Content-Type': 'text/csv' }).end('one,two');
  }
  if (request.url === '/data.zip') {
    return response.writeHead(200, { 'Content-Type': 'application/zip' }).end(zip);
  }
  if (request.url === '/lesson.txt' || request.url === '/event.ics') {
    return response
      .writeHead(200, {
        'Content-Disposition': 'attachment; filename="' + request.url.slice(1) + '"',
        'Content-Type': 'text/plain',
      })
      .end(request.url === '/lesson.txt' ? 'Lesson' : calendar);
  }
  response.writeHead(200, { 'Content-Type': 'text/html' }).end(`
    <a href="/lesson.txt">Lesson</a>
    <a href="/event.ics" download>Calendar</a>
    <button onclick="save('example.csv')">Export</button>
    <button onclick="save('data.zip')">Data</button>
    <script>${save}</script>
    <iframe src="http://127.0.0.1:${port(other)}/"></iframe>`);
});

const profile = await mkdtemp(path.join(tmpdir(), 'lms-downloads-'));
let app;
try {
  for (const server of [other, lms]) {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
  }
  app = await electron.launch({
    executablePath,
    args: [path.resolve(import.meta.dirname, '../..'), '--hidden', '--user-data-dir=' + profile],
    timeout: 30000,
  });
  const launcher = await app.firstWindow();
  await app.evaluate(({ dialog, shell }, folder) => {
    const state = Object.assign(dialog, {
      names: [],
      messages: [],
      cancel: false,
      opened: undefined,
    });
    Object.assign(dialog, {
      showSaveDialogSync(_win, options) {
        state.names.push(options.defaultPath);
        if (state.cancel) {
          return undefined;
        }
        return folder + '/file' + state.names.length;
      },
      async showMessageBox(_win, options) {
        state.messages.push(options.message);
      },
    });
    const opened = async () => {
      state.opened = true;
    };
    Object.assign(shell, { openPath: opened, openExternal: opened });
  }, profile);
  const opened = nextSite(app, 20000);
  const origin = 'http://127.0.0.1:' + port(lms);
  assert.equal(await launcher.evaluate((url) => window.desktop.connect(url), origin), null);
  const page = await opened;
  const win = await siteWindow(app, page);
  await win.evaluate(async (w) => {
    w.results = [];
    w.contentView.children[0].webContents.session.on('will-download', (event, item) => {
      if (event.defaultPrevented) {
        w.results.push('stopped');
      } else {
        item.once('done', (_event, state) => w.results.push(state));
      }
    });
    await w.contentView.children[0].webContents.executeJavaScript("save('example.csv')", false);
  });
  const results = () => win.evaluate((w) => w.results);
  await expect.poll(results).toEqual(['stopped']);
  const messages = () => app.evaluate(({ dialog }) => dialog.messages);
  await expect.poll(messages).toEqual(['Start the download from the page.']);
  /** @type {[string, string, string | import('node:buffer').Buffer][]} */
  const files = [
    ['Lesson', 'lesson.txt', 'Lesson'],
    ['Export', 'example.csv', 'one,two'],
    ['Data', 'data.zip', zip],
    ['Calendar', 'event.ics', calendar],
  ];
  for (const [index, [label, name, content]] of files.entries()) {
    await page.getByText(label, { exact: true }).click();
    await expect.poll(async () => (await results())[index + 1]).toBe('completed');
    assert.equal(await app.evaluate(({ dialog }) => dialog.names.at(-1)), name);
    assert.deepEqual(
      await readFile(path.join(profile, 'file' + (index + 1))),
      Buffer.from(content),
    );
  }
  await page.frameLocator('iframe').getByText('Other file').click();
  await expect
    .poll(async () => (await messages()).at(-1))
    .toBe('Only files from this LMS can be saved.');
  await app.evaluate(({ dialog }) => (dialog.cancel = true));
  await page.getByText('Export').click();
  await expect.poll(async () => (await messages()).at(-1)).toBe('Download canceled.');
  assert.equal(await app.evaluate(({ dialog }) => dialog.names.length), files.length + 1);
  assert.equal(await app.evaluate(({ dialog }) => dialog.opened), undefined);
} finally {
  lms.close();
  other.close();
  await app?.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 4 });
}
