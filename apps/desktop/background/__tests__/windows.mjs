/* global window, document */
import assert from 'node:assert/strict';
import { info } from 'node:console';
import { settings } from './manage.mjs';
import { requests, server, courses, course, address } from './window-fixture.mjs';
import { mkdir, mkdtemp } from 'node:fs/promises';

import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { _electron as electron, expect as check } from '@playwright/test';
import { executablePath, nextSite } from '../../__tests__/runtime.mjs';
import { openTool } from '../../__tests__/settings.mjs';

const expect = check.configure({ timeout: 30000 });
const profile = await mkdtemp(path.join(tmpdir(), 'your-lms-background-'));
const output = process.env.DESKTOP_EVIDENCE;
/** @type {import('@playwright/test').ElectronApplication} */
let app;

async function start(background = false) {
  app = await electron.launch({
    executablePath,
    args: [
      path.resolve(import.meta.dirname, background ? 'restart.mjs' : '../..'),
      '--user-data-dir=' + profile,
      ...(background ? ['--background'] : []),
    ],
    timeout: 60000,
  });
  if (background) {
    // On a slow shutdown the alarm can become due before the new process
    // starts. In that case the reminder itself must be the first window.
    return app.firstWindow({ timeout: 60000 });
  }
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
  const opened = nextSite(app);
  await launcher.getByLabel('LMS address').press('Enter');
  const home = await opened;
  await expect(home.locator('h1')).toHaveText('Learner home');
  assert.equal(await home.evaluate(() => 'preferences' in window || 'notice' in window), false);
  const editor = await openTool(app, home, 'course-notifications');
  await expect(editor.locator('#enabled')).toBeEnabled();
  await editor.locator('#enabled').check();
  await capture(editor, 'notifications');
  await editor.locator('#quiet').uncheck();
  await editor.locator('#upcoming').uncheck();
  await clickAndClose(editor, editor.getByText('Save changes'));
  return home;
}

async function arm(home, first) {
  const panel = await openTool(app, home, 'today-and-next');
  await expect(panel.locator('article')).toHaveCount(3);
  await capture(panel, 'today');
  if (first) {
    await panel.locator('.remind').first().click();
    const hour = panel.getByText('In 1 hour');
    await expect(hour).toBeVisible();
    await capture(panel, 'remind-me');
    await hour.click();
    await expect(panel.locator('.remind').first()).toHaveText('Change');
  }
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

async function clickReminder(title = 'Field notes is due today', restored) {
  const toast = restored ?? (await app.waitForEvent('window', { timeout: 60000 }));
  await expect(toast.locator('strong')).toHaveText(title);
  await expect(toast.locator('#later')).toBeVisible();
  await expect(toast.locator('#later')).toHaveText('Remind me later');
  await expect(toast.locator('#open')).toHaveText('Continue');
  await capture(toast, title === 'Field notes is due today' ? 'reminder' : 'overdue');
  const opened = nextSite(app, 30000);
  await clickAndClose(toast, toast.locator('#open'));
  const destination = await opened;
  await expect(destination).toHaveURL(course);
  await expect(destination.locator('h1')).toHaveText('Welcome to your LMS');
  if (restored) {
    await capture(destination, 'sample-lesson');
  }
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
  return clickReminder('Field notes is overdue');
}

async function email(app, raw) {
  await app.evaluate(({ app }, raw) => app.emit('second-instance', {}, ['app', raw]), raw);
}

try {
  const launcher = await start();
  await arm(await connect(launcher), true);
  const first = await clickReminder();
  await arm(first, false);
  await app.close();
  const restored = await start(true);
  assert.equal(app.windows().length, 1);
  const afterRestart = await clickReminder('Field notes is due today', restored);
  const late = await courseReminder(afterRestart);
  const raw = 'yourlms://open?site=' + encodeURIComponent(address) + '&path=%2Flearner';
  await email(app, raw.replace('learner', 'logout'));
  await expect(late).toHaveURL(course);
  await email(app, raw);
  await expect(late).toHaveURL(address + '/learner');
  await settings(app, profile, capture);
  await email(app, raw);
  await expect.poll(() => app.windows().length).toBe(1);
  info('Restart, second click and removal passed.');
} finally {
  server.close();
  await app?.close();
}
