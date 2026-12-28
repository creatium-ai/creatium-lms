/* global AbortSignal, document, navigator, window */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { _electron as electron, expect } from '@playwright/test';
import { executablePath, port } from '../../__tests__/runtime.mjs';
import { closeApp, within } from './wait.mjs';

const player = '<button onclick="document.body.requestFullscreen()">Full screen</button>';
const coach = createServer((request, response) => {
  if (request.url === '/package') {
    return response
      .writeHead(200, { 'Content-Type': 'text/html' })
      .end('<iframe src="/content" allow="fullscreen"></iframe>');
  }
  response.writeHead(200, { 'Content-Type': 'text/html' }).end(player);
});
const lms = createServer((_request, response) => {
  const source = 'http://127.0.0.1:' + port(coach);
  response.writeHead(200, { 'Content-Type': 'text/html' }).end(`
    ${player}
    <script>
      window.automaticFullscreen = document.body.requestFullscreen().then(() => true, () => false);
    </script>
    <iframe src="${source}/practice" allow="microphone; camera; fullscreen"></iframe>
    <iframe src="${source}/other"></iframe>
    <iframe src="${source}/package" allow="fullscreen"></iframe>`);
});

async function capture(frame, type) {
  const result = frame.evaluate(async (device) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ [device]: true });
      stream.getTracks().forEach((track) => track.stop());
      return true;
    } catch (error) {
      return error.name;
    }
  }, type);
  return within(type + ' capture in ' + frame.url(), result);
}

async function connect(app, launcher, address) {
  const [page, error] = await Promise.all([
    app.waitForEvent('window', { timeout: 20000 }),
    within(
      'connect to ' + address,
      launcher.evaluate((url) => window.desktop.connect(url), address),
      20000,
    ),
  ]);
  assert.equal(error, null);
  return page;
}

const profile = await mkdtemp(path.join(tmpdir(), 'lms-permissions-'));
let app;
try {
  for (const server of [coach, lms]) {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening', { signal: AbortSignal.timeout(5000) });
  }
  const origin = 'http://127.0.0.1:' + port(lms);
  app = await electron.launch({
    executablePath,
    env: { ...process.env, PORTABLE_EXECUTABLE_FILE: 'portable.exe' },
    args: [
      path.resolve(import.meta.dirname, '../..'),
      '--hidden',
      '--use-fake-device-for-media-stream',
      // Hidden fixture windows never receive operating system focus.
      '--disable-features=UserMediaCaptureOnFocus,SuppressFullscreenFromUnfocusedView',
      '--user-data-dir=' + profile,
    ],
    timeout: 20000,
  });
  app.context().setDefaultTimeout(10000);
  const launcher = await app.firstWindow({ timeout: 15000 });
  await within(
    'dialog setup',
    app.evaluate(({ dialog, systemPreferences }) => {
      const questions = [];
      Object.assign(dialog, {
        questions,
        async showMessageBox(_win, question) {
          questions.push(question);
          return {
            response:
              question.message.includes('microphone') || question.buttons.length > 2 ? 1 : 0,
          };
        },
      });
      if (systemPreferences.askForMediaAccess) {
        systemPreferences.askForMediaAccess = async () => true;
        systemPreferences.getMediaAccessStatus = () => 'granted';
      }
    }),
  );
  const questions = () =>
    within(
      'device questions',
      app.evaluate(({ dialog }) => dialog.questions),
    );
  const page = await connect(app, launcher, origin + '/one');
  // Playwright evaluates scripts with a user gesture. Read the request made on page load.
  assert.equal(
    await within(
      'automatic full screen',
      page.evaluate(() => window.automaticFullscreen),
    ),
    false,
  );
  const practice = page.frame({ url: /\/practice$/ });
  const tool = 'http://127.0.0.1:' + port(coach);
  const other = page.frame({ url: /\/other$/ });
  assert.equal(await capture(other, 'audio'), 'NotAllowedError');
  assert.deepEqual(await questions(), []);
  assert.equal(await capture(practice, 'audio'), true);
  assert.equal(await capture(page, 'audio'), true);
  assert.equal(await capture(other, 'audio'), 'NotAllowedError');
  assert.equal(await capture(practice, 'video'), 'NotAllowedError');
  assert.equal(await capture(page, 'video'), 'NotAllowedError');
  assert.deepEqual(
    (await questions()).map((q) => q.detail),
    [tool, origin + '/one', tool, origin + '/one'],
  );
  const second = await connect(app, launcher, origin + '/two');
  assert.equal(await capture(second, 'audio'), true);
  assert.equal((await questions())[4].detail, origin + '/two');

  const [settings] = await Promise.all([
    app.waitForEvent('window', { timeout: 15000 }),
    within(
      'Settings menu',
      app.evaluate(({ Menu }) => {
        const file = Menu.getApplicationMenu().items.find((item) => item.label === 'File');
        file.submenu.items.find((item) => item.label.startsWith('Settings')).click();
      }),
    ),
  ]);
  const lesson = settings.getByRole('group', { name: tool });
  await expect(settings.getByText(tool, { exact: true })).toBeVisible();
  await expect(settings.getByText('Camera (Blocked)')).toHaveCount(2);
  await expect(lesson.getByText('Camera (Blocked)')).toBeVisible();
  if (process.platform === 'win32') {
    await expect(settings.getByText('Open when the computer starts')).toBeHidden();
    assert.equal(
      await within(
        'startup settings',
        settings.evaluate(async () => (await window.preferences.read()).supported),
      ),
      false,
    );
  }
  await lesson.getByRole('button', { name: 'Camera (Blocked)' }).click();
  await expect(lesson.getByText('Camera (Allowed)')).toBeVisible();
  assert.equal(await capture(practice, 'video'), true);
  assert.equal(await capture(page, 'video'), 'NotAllowedError');
  await settings.getByRole('button', { name: 'Camera (Blocked)' }).click();
  await expect(settings.getByText('Camera (Allowed)')).toHaveCount(2);
  assert.equal(await capture(page, 'video'), true);
  assert.equal((await questions()).length, 7);

  const full = () =>
    Promise.all(
      [page, practice].map((frame) =>
        within(
          'full screen state in ' + frame.url(),
          frame.evaluate(() => Boolean(document.fullscreenElement)),
        ),
      ),
    );
  assert.deepEqual(await full(), [false, false]);
  // A hidden window sometimes leaves its first full screen request unanswered, so ask again.
  const enter = (ask, state, wanted) =>
    expect(async () => {
      await ask();
      await expect.poll(state, { timeout: 2000 }).toEqual(wanted);
    }).toPass({ timeout: 15000 });
  const escape = () => within('Escape', page.keyboard.press('Escape'));
  await enter(() => practice.getByRole('button').click(), full, [true, true]);
  await escape();
  await expect.poll(full).toEqual([false, false]);

  const content = page.frame({ url: /\/content$/ });
  const nested = () => content.evaluate(() => Boolean(document.fullscreenElement));
  await enter(() => content.getByRole('button').click(), nested, true);
  await escape();
  await expect.poll(nested).toBe(false);

  // Playwright's keys skip the event that the app listens to. These arrive like a real keyboard's.
  const pressEnter = () =>
    app.evaluate(({ webContents }, address) => {
      const target = webContents.getAllWebContents().find((item) => item.getURL() === address);
      for (const type of ['keyDown', 'char', 'keyUp']) {
        target.sendInputEvent({ type, keyCode: 'Enter' });
      }
    }, page.url());
  const own = () => page.evaluate(() => Boolean(document.fullscreenElement));
  await page.getByRole('button').focus();
  await enter(pressEnter, own, true);
  await escape();
  await expect.poll(own).toBe(false);
} finally {
  for (const server of [lms, coach]) {
    server.close();
    server.closeAllConnections();
  }
  try {
    if (app) {
      await closeApp(app);
    }
  } finally {
    await within('profile cleanup', rm(profile, { recursive: true, force: true, maxRetries: 5 }));
  }
}
