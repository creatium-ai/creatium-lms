/* global document, localStorage, window */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { URL } from 'node:url';
import { _electron as electron, expect } from '@playwright/test';
import { executablePath, port } from '../../__tests__/runtime.mjs';
import { openTool } from '../../__tests__/settings.mjs';
import { newSite } from '../store.mjs';

const profile = await mkdtemp(join(tmpdir(), 'lms-recovery-'));
const firstId = '65a86b38-2a1a-451d-988b-0ea7431f39e0';
const secondId = '92e82ca8-98d9-435e-a496-4d0bd7e45bf0';
const course = '/courses/' + firstId;
const requests = [];
const courseReads = [];
const server = createServer((request, response) => {
  requests.push(request.url);
  if (request.url.startsWith('/learner-api/me/courses?')) {
    const send = courseReads.shift();
    return send ? send(response) : response.writeHead(401).end();
  }
  if (request.url === '/admin/people') {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return response.end('<title>People · Art school admin</title>');
  }
  if (request.url === '/again') {
    response.setHeader(
      'Set-Cookie',
      'lms_refresh_token=' + randomUUID() + '; HttpOnly; SameSite=Lax; Path=/',
    );
  }
  if (request.url === course) {
    response.writeHead(307, { Location: '/account/lms/open?address=two&course=' + firstId }).end();
    return;
  }
  const id = request.url === '/two' ? secondId : firstId;
  if (request.url === '/one' || request.url === '/two') {
    response.setHeader('Set-Cookie', 'lms_company=' + id + '; HttpOnly; SameSite=Lax; Path=/');
  }
  response.writeHead(200, { 'Content-Type': 'text/html' });
  response.end(
    '<script>localStorage.setItem("lms_open","' + id + '")</script><h1>Course list</h1>',
  );
});

async function launch(text, check) {
  if (text !== undefined) {
    await writeFile(join(profile, 'background.json'), text);
  }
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

async function checkNames(origin) {
  const other = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end('<title>Home · Art school</title><h1>Course list</h1>');
  });
  try {
    other.listen(0, '127.0.0.1');
    await once(other, 'listening');
    const first = new URL(origin + '/one');
    const second = new URL('http://127.0.0.1:' + port(other) + '/two');
    let saved;
    await launch('{"sites":[]}', async (app, launcher) => {
      const page = await open(app, launcher, first.href);
      const win = await app.browserWindow(page);
      const title = () => win.evaluate((w) => w.getTitle());
      assert.equal(await title(), first.host);
      await page.evaluate(() => {
        document.title = 'Home · Art school';
      });
      await expect.poll(title).toBe('Art school · ' + first.host);
      await page.evaluate(() => {
        document.title = 'Home · Other\u202e school';
      });
      await page.goto(origin + '/admin/people');
      await expect(page).toHaveTitle('People · Art school admin');
      await expect.poll(title).toBe('Art school · ' + first.host);
      const next = await open(app, launcher, second.href);
      const secondWin = await app.browserWindow(next);
      assert.equal(await secondWin.evaluate((w) => w.getTitle()), 'Art school · ' + second.host);
      assert.equal(await title(), 'Art school · ' + first.host);
      const settings = await openTool(app, page, 'course-notifications');
      await expect(settings.locator('#address')).toContainText(first.host);
      // Hidden windows remove their temporary sites when closed.
      saved = await readFile(join(profile, 'background.json'), 'utf8');
    });
    await launch(saved, async (app, launcher) => {
      await expect(launcher.locator('li button')).toContainText(['Art school', 'Art school']);
      await expect(launcher.locator('li small')).toHaveText([first.host, second.host]);
      const quick = await openTool(app, launcher, 'quick-open');
      await expect(quick.locator('#name')).toContainText(second.host);
      const page = await open(app, launcher, first.href);
      const win = await app.browserWindow(page);
      assert.equal(await win.evaluate((w) => w.getTitle()), 'Art school · ' + first.host);
    });
  } finally {
    other.close();
    other.closeAllConnections();
  }
}

async function checkCourseLists(app, launcher, origin) {
  const now = Date.now();
  const rows = Array.from({ length: 1251 }, () => ({
    enrolmentId: randomUUID(),
    dueAt: null,
    course: { id: randomUUID() },
    state: 'not_started',
    available: true,
  }));
  rows.at(-1).dueAt = new Date(now + 86400000).toISOString();
  const notices = [];
  for (const path of ['/learner', '/courses']) {
    await open(app, launcher, origin + path);
    for (let start = 0; start < rows.length; start += 25) {
      const items = rows.slice(start, start + 25);
      const nextCursor = start + 25 < rows.length ? String(start + 25) : null;
      courseReads.push((response) =>
        response
          .writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify({ items, nextCursor })),
      );
    }
    const result = await app.evaluate(async ({ app }, time) => {
      const monitor = app.activeMonitor();
      monitor.clock = () => time;
      const shown = [];
      const show = monitor.actions.show;
      monitor.actions.show = (title, click) => {
        shown.push(title);
        return show(title, click);
      };
      const error = await monitor.save({ ...monitor.preferences(), enabled: true, quiet: false });
      return { error, count: monitor.site.rows?.length, shown };
    }, now);
    assert.equal(result.error, undefined);
    assert.equal(result.count, rows.length);
    assert.equal(courseReads.length, 0);
    notices.push(...result.shown);
  }
  assert.deepEqual(notices, ['A course is due tomorrow']);
}

async function checkTimes(app, page, handle, send) {
  courseReads.push(send);
  const panel = await openTool(app, page, 'today-and-next');
  const session = await panel.context().newCDPSession(panel);
  const alarms = () => handle.evaluate((monitor) => monitor.site.alarms);
  for (const [timezoneId, spring, fall] of [
    ['America/New_York', '2026-03-08T06:30:15.123Z', '2026-11-01T05:30:15.123Z'],
    ['Europe/Berlin', '2026-03-29T00:30:15.123Z', '2026-10-25T00:30:15.123Z'],
  ]) {
    await session.send('Emulation.setTimezoneOverride', { timezoneId });
    for (const instant of [spring, fall]) {
      const now = Date.parse(instant);
      await handle.evaluate((monitor, time) => {
        monitor.clock = () => time;
      }, now);
      await panel.evaluate((time) => {
        Date.now = () => time;
      }, now);
      await panel.locator('.remind').click();
      if (instant === spring) {
        await panel.locator('#when').fill(spring.slice(0, 10) + 'T02:30');
        await panel.locator('#save').click();
        await expect(panel.getByRole('alert')).toContainText('That time does not exist.');
        assert.deepEqual(await alarms(), []);
      }
      courseReads.push(send, send);
      await panel.getByText('In 1 hour').click();
      await expect(panel.locator('.remind')).toHaveText('Change');
      assert.deepEqual(await alarms(), [{ key: secondId, at: now + 3600000 }]);
      courseReads.push(send);
      await panel.locator('.remind').click();
      await panel.locator('#remove').click();
      await expect(panel.locator('.remind')).toHaveText('Remind me');
    }
  }
  await panel.close();
}

async function checkReminder(app, page, handle) {
  const now = Date.now();
  const row = {
    enrolmentId: secondId,
    course: { id: firstId },
    dueAt: new Date(now + 86400000).toISOString(),
    state: 'in_progress',
    available: true,
  };
  const send = (response) =>
    response
      .writeHead(200, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ items: [row] }));
  await checkTimes(app, page, handle, send);
  courseReads.push(send);
  const saved = await handle.evaluate(
    async (monitor, { now, key }) => {
      monitor.actions.power = () => ({});
      monitor.clock = () => now;
      monitor.site.options = { ...monitor.preferences(), quiet: false };
      monitor.shown = [];
      const show = monitor.actions.show;
      monitor.actions.show = (title, click) => {
        monitor.shown.push(title);
        return show(title, click);
      };
      return monitor.choose(key, now + 60000);
    },
    { now, key: secondId },
  );
  assert.equal(saved, true);
  const tick = (minutes) =>
    handle.evaluate(
      async (monitor, time) => {
        monitor.clock = () => time;
        await monitor.tick();
        return {
          alarms: monitor.site.alarms.length,
          shown: monitor.shown,
          retryAt: monitor.site.retryAt,
        };
      },
      now + minutes * 60000,
    );
  courseReads.push((response) => response.writeHead(429, { 'Retry-After': '7200' }).end());
  const waiting = await tick(1);
  assert.deepEqual(waiting, { alarms: 1, shown: [], retryAt: now + 121 * 60000 });
  row.state = 'completed';
  courseReads.push(send);
  assert.deepEqual(await tick(120), waiting);
  assert.equal(courseReads.length, 1);
  const checked = await tick(124);
  assert.equal(courseReads.length, 0);
  assert.equal(checked.alarms, 0);
  assert.deepEqual(checked.shown, []);

  row.state = 'in_progress';
  for (const sameLearner of [true, false]) {
    courseReads.push(send, send);
    const saved = await handle.evaluate(async (monitor, key) => {
      await monitor.save({ ...monitor.preferences(), enabled: true, upcoming: false });
      return monitor.choose(key, monitor.clock() + 60000);
    }, secondId);
    assert.equal(saved, true);
    courseReads.push((response) => response.writeHead(401).end());
    const paused = await tick(sameLearner ? 125 : 127);
    assert.equal(paused.alarms, 1);
    assert.match(paused.shown.at(-1), /Sign in/);
    assert.deepEqual(await tick(sameLearner ? 126 : 128), paused);
    if (!sameLearner) {
      row.enrolmentId = randomUUID();
    }
    courseReads.push(send);
    await page.goto(new URL('/again', page.url()).href);
    await expect.poll(() => handle.evaluate((monitor) => monitor.site.rows.length)).toBe(1);
    assert.equal(await handle.evaluate((monitor) => monitor.preferences().enabled), sameLearner);
    const shown = await handle.evaluate((monitor) => monitor.shown);
    assert.equal(shown.filter((title) => title === 'Course reminder').length, 1);
  }
}

async function checkSavedHome(app, launcher, site) {
  const row = {
    enrolmentId: randomUUID(),
    course: { id: firstId, title: 'Field notes' },
    dueAt: new Date(Date.now() + 86400000).toISOString(),
    state: 'not_started',
    available: true,
  };
  courseReads.push((response) =>
    response
      .writeHead(200, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ items: [row] })),
  );
  const opening = app.waitForEvent('window', { timeout: 15000 });
  await app.evaluate(({ app }) => app.showToday());
  const today = await opening;
  await expect(today.locator('#courses strong')).toHaveText(row.course.title);
  await today.close();
  const saved = await readFile(join(profile, 'background.json'), 'utf8');
  assert.ok(!saved.includes(row.course.title));

  requests.length = 0;
  const quick = await openTool(app, launcher, 'quick-open');
  const option = quick.getByRole('option');
  await expect(option.locator('strong')).toHaveText('Open');
  await quick.getByRole('combobox').fill('notes');
  await expect(option.locator('strong')).toHaveText('Open');
  assert.deepEqual(requests, []);
  const opened = app.waitForEvent('window', { timeout: 15000 });
  await option.click();
  const home = await opened;
  await expect(home).toHaveURL(site.address);
  await expect(home.getByRole('heading')).toHaveText('Course list');
  assert.equal(await home.evaluate(() => 'quick' in window), false);
  const win = await app.browserWindow(home);
  assert.ok(
    await app.evaluate(
      ({ session }, { win, partition }) =>
        win.webContents.session === session.fromPartition(partition),
      { win, partition: 'lms-' + site.partition },
    ),
  );
  assert.ok(!requests.some((url) => url.startsWith('/learner-api/')));
}

async function checkQuickOpen(app, firstMonitor, second) {
  const send = (response) => {
    const items = [{ available: true, course: { id: firstId, title: 'Field notes' } }];
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ items }));
  };
  courseReads.push(send);
  const quick = await openTool(app, second, 'quick-open');
  const options = quick.getByRole('option');
  await expect(options).toContainText(['Field notes']);
  await firstMonitor.evaluate((monitor) => monitor.refresh(true));
  await expect(options).toHaveCount(1);

  let delayed;
  courseReads.push((response) => {
    delayed = response;
  });
  const answer = quick.evaluate(() => window.quick.find(''));
  await expect.poll(() => Boolean(delayed)).toBe(true);
  await app.evaluate(({ app }) => app.activeMonitor().refresh(true));
  try {
    await expect(options).toHaveCount(0);
    await expect(quick.locator('#name')).toBeEmpty();
  } finally {
    send(delayed);
    assert.equal(await answer, undefined);
  }
}

function followLink(app, address, route) {
  return app.evaluate(
    ({ app }, link) => app.emit('second-instance', {}, ['app', link]),
    'yourlms://open?site=' + encodeURIComponent(address) + '&path=' + encodeURIComponent(route),
  );
}

async function checkLinks(app, page, address, origin) {
  await app.evaluate(({ dialog }) => {
    dialog.messages = [];
  });
  const follow = (route) => followLink(app, address, route);
  const messages = () => app.evaluate(({ dialog }) => dialog.messages);
  await page.goto(origin + '/two');
  requests.length = 0;
  for (const route of ['/learner', '/courses', course, course + '/items/' + secondId]) {
    const count = (await messages()).length;
    await follow(route);
    await expect.poll(messages).toHaveLength(count + 1);
    assert.equal(page.url(), origin + '/two');
    assert.equal((await messages()).at(-1), 'This page belongs to another company.');
  }
  assert.ok(!requests.some((url) => url === '/learner' || url.startsWith('/courses')));
  await page.goto(address);
  await follow('/courses');
  await expect(page).toHaveURL(origin + '/courses');
  await page.waitForLoadState();
  await follow(course);
  await expect.poll(messages).toHaveLength(5);
  assert.equal((await messages()).at(-1), 'This page belongs to another company.');
  assert.ok(requests.includes(course));
  assert.ok(!requests.some((url) => url.startsWith('/account/lms/open')));
}

try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + port(server);
  await checkNames(origin);
  const file = join(profile, 'background.json');
  await rm(file, { force: true });
  await mkdir(file);
  await launch(undefined, async (app) => {
    assert.deepEqual(await app.evaluate(({ dialog }) => dialog.messages), [
      'Could not load LMS settings. Changes will not be saved.',
    ]);
  });
  await rm(file, { recursive: true });
  const notice = 'Some LMS settings were damaged. We saved a copy here.';
  for (const text of ['', '{"sites":[', undefined]) {
    await launch(text, async (app, launcher) => {
      assert.deepEqual(await launcher.evaluate(() => window.desktop.addresses()), []);
      const messages = await app.evaluate(({ dialog }) => dialog.messages);
      assert.deepEqual(messages, text === undefined ? [] : [notice]);
      if (text !== undefined) {
        const backup = await app.evaluate(({ dialog }) => dialog.detail);
        assert.ok(backup.startsWith(file + '.damaged-'));
        assert.equal(await readFile(backup, 'utf8'), text);
      }
    });
  }
  const home = newSite(origin + '/one');
  await launch(JSON.stringify({ sites: [home] }), async (app) => {
    requests.length = 0;
    await followLink(app, home.address, '/courses');
    await expect
      .poll(() => app.evaluate(({ dialog }) => dialog.messages))
      .toEqual(['Sign in to your LMS first.']);
    assert.deepEqual(requests, []);
  });
  await launch('{"sites":[]}', (app, launcher) => checkCourseLists(app, launcher, origin));
  const one = { ...newSite(origin + '/one'), id: firstId };
  const two = { ...newSite(origin + '/two'), id: secondId };
  await launch(JSON.stringify({ sites: [one, two], active: two.address }), (app, launcher) =>
    checkSavedHome(app, launcher, two),
  );
  const sites = [{ ...one, rows: true }, { ...one, address: origin + '/other' }, two];
  await launch(JSON.stringify({ sites }), async (app, launcher) => {
    const saved = await launcher.evaluate(() => window.desktop.addresses());
    assert.deepEqual(
      saved.map((site) => site.address),
      [one.address, two.address],
    );
    const first = await open(app, launcher, one.address);
    const firstMonitor = await app.evaluateHandle(({ app }) => app.activeMonitor());
    await checkReminder(app, first, firstMonitor);
    await first.evaluate(() => localStorage.setItem('test', 'first'));
    const second = await open(app, launcher, two.address);
    assert.equal(await second.evaluate(() => localStorage.getItem('test')), null);
    await checkQuickOpen(app, firstMonitor, second);
    await checkLinks(app, first, one.address, origin);
  });
} finally {
  server.close();
  server.closeAllConnections();
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
