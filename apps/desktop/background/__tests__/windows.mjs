/* global window, document */
import assert from 'node:assert/strict';
import { info } from 'node:console';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { _electron as electron, expect as check } from '@playwright/test';
import executablePath from 'electron';
import { companyPage, openTool } from '../../__tests__/settings.mjs';

const expect = check.configure({ timeout: 30000 });
const profile = await mkdtemp(path.join(tmpdir(), 'your-lms-background-'));
const output = process.env.DESKTOP_EVIDENCE;
const day = 86400000;
const courses = ['Field notes', 'Lighting a portrait', 'Studio safety'].map((title, i) => ({
  course: { title, id: '92e82ca8-98d9-435e-a496-4d0bd7e45bf' + i },
  enrolmentId: '597253e5-8cb3-44c0-83ef-e890670f535' + i,
  dueAt: new Date(Math.floor(Date.now() / day) * day + day * [1, 2, 0][i] - 1).toISOString(),
  state: i === 0 ? 'in_progress' : 'not_started',
  available: true,
}));
const lesson = await readFile(
  path.resolve(import.meta.dirname, '../../../web/public/entry/sample.html'),
);
const picture = await readFile(
  path.resolve(import.meta.dirname, '../../../web/public/entry/sample.webp'),
);
const requests = [];
const server = createServer((request, response) => {
  if (request.url.startsWith('/learner-api/me/courses?')) {
    const authorized =
      request.headers.cookie?.includes('fictional=one') &&
      request.headers['sec-fetch-site'] === 'same-origin';
    requests.push(Boolean(authorized));
    response.writeHead(authorized ? 200 : 401, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ items: courses }));
  } else if (request.url.endsWith('.webp')) {
    response.writeHead(200, { 'Content-Type': 'image/webp' }).end(picture);
  } else if (request.url.startsWith('/courses/')) {
    response.writeHead(200, { 'Content-Type': 'text/html' }).end(companyPage + lesson);
  } else {
    response.setHeader('Set-Cookie', 'fictional=one; HttpOnly; SameSite=Lax; Path=/; Max-Age=600');
    response
      .writeHead(200, { 'Content-Type': 'text/html' })
      .end(companyPage + '<h1>Learner home</h1>');
  }
});

server.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = 'http://127.0.0.1:' + server.address().port;
const course = address + '/courses/' + courses[0].course.id;
let app;

async function start() {
  app = await electron.launch({
    executablePath,
    args: [path.resolve(import.meta.dirname, '../..'), '--user-data-dir=' + profile],
    timeout: 60000,
  });
  const chooser = await app.firstWindow();
  await expect(chooser.getByLabel('LMS address')).toBeVisible();
  return chooser;
}

async function capture(page, name) {
  if (!output) {
    return;
  }
  await mkdir(output, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(output, name + '.png') });
}

// A frameless Electron window can close on mouse-up, before Playwright sees
// the click acknowledgement. In that case require the actual close event.
async function clickAndClose(page, button) {
  const closed = page.waitForEvent('close', { timeout: 30000 });
  const click = button.click().catch((error) => {
    if (!error.message.includes('has been closed')) {
      throw error;
    }
  });
  await Promise.all([closed, click]);
}

async function connect(launcher) {
  await launcher.getByLabel('LMS address').fill(address);
  const opened = app.waitForEvent('window');
  await launcher.getByLabel('LMS address').press('Enter');
  const home = await opened;
  await expect(home.locator('h1')).toHaveText('Learner home');
  assert.equal(await home.evaluate(() => 'preferences' in window || 'notice' in window), false);
  const editor = await openTool(app, home, 'course-notifications');
  await expect(editor.locator('#enabled')).toBeEnabled();
  await editor.locator('#enabled').check();
  await editor.locator('#quiet').uncheck();
  await editor.locator('#upcoming').uncheck();
  await clickAndClose(editor, editor.getByText('Save changes'));
  return home;
}

async function arm(home, first) {
  const panel = await openTool(app, home, 'today-and-next');
  await expect(panel.locator('article')).toHaveCount(3);
  await capture(panel, 'today');
  // Same sandboxed local action as Save reminder, with seconds instead of whole minutes.
  assert.ok(
    await panel.evaluate(({ key, delay }) => window.today.remind(key, Date.now() + delay), {
      key: courses[0].enrolmentId,
      delay: first ? 10000 : 35000,
    }),
  );
  await panel.close();
  const hint = first && app.waitForEvent('window');
  await home.close();
  if (hint) {
    const page = await hint;
    await expect(page.locator('strong')).toHaveText('Your LMS is still running');
    await capture(page, 'first-close');
    await clickAndClose(page, page.getByLabel('Dismiss'));
  }
  await empty();
}

async function empty() {
  await expect
    .poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length))
    .toBe(0);
  info('Confirmed zero BrowserWindows.');
}

async function clickReminder(title = 'Course reminder') {
  const toast = await app.waitForEvent('window', { timeout: 60000 });
  await expect(toast.locator('strong')).toHaveText(title);
  await capture(toast, title === 'Course reminder' ? 'reminder' : 'overdue');
  const opened = app.waitForEvent('window', { timeout: 30000 });
  await clickAndClose(toast, toast.locator('#open'));
  const destination = await opened;
  await expect(destination).toHaveURL(course);
  await expect(destination.locator('h1')).toHaveText('Welcome to your LMS');
  assert.ok(requests.every(Boolean));
  info('Clicked the reminder and reached the expected course.');
  return destination;
}

async function courseReminder(home) {
  courses[0].dueAt = new Date(Date.now() + 9000).toISOString();
  courses[2].state = 'completed';
  const editor = await openTool(app, home, 'course-notifications');
  await expect(editor.locator('#enabled')).toBeChecked();
  await editor.locator('#overdue').check();
  await clickAndClose(editor, editor.getByText('Save changes'));
  await home.close();
  await empty();
  return clickReminder('A course is overdue');
}

try {
  const launcher = await start();
  await arm(await connect(launcher), true);
  const first = await clickReminder();
  await arm(first, false);
  await app.close();
  const restored = await start();
  await expect(restored.locator('li')).toHaveCount(1);
  await restored.close();
  await empty();
  const afterRestart = await clickReminder();
  await courseReminder(afterRestart);
  info('Restart and second click passed.');
} finally {
  server.close();
  await app?.close();
}
