/* global document */
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { profile, courseReads, launch, open } from './recovery.mjs';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { URL } from 'node:url';
import { siteWindow, port } from '../../__tests__/runtime.mjs';
import { openTool } from '../../__tests__/settings.mjs';
export async function checkNames(origin) {
  const other = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end('<title>Home · Art school</title><h1>Course list</h1>');
  });
  try {
    other.listen(0, '127.0.0.1');
    await once(other, 'listening');
    const first = new URL(origin + '/one');
    const second = new URL('http://127.0.0.1:' + port(other) + '/two');
    await verifyNames(origin, first, second);
  } finally {
    other.close();
    other.closeAllConnections();
  }
}
async function verifyNames(origin, first, second) {
  let saved;
  await launch('{"sites":[]}', async (app, initialWindow) => {
    const page = await open(app, initialWindow, first.href);
    const win = await siteWindow(app, page);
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
    const next = await open(app, initialWindow, second.href);
    const secondWin = await siteWindow(app, next);
    assert.equal(await secondWin.evaluate((w) => w.getTitle()), 'Art school · ' + second.host);
    assert.equal(await title(), 'Art school · ' + first.host);
    const settings = await openTool(app, page, 'course-notifications');
    await expect(settings.locator('#address')).toContainText(first.host);
    // Hidden windows remove their temporary sites when closed.
    saved = await readFile(join(profile, 'background.json'), 'utf8');
  });
  await launch(saved, async (app, initialWindow) => {
    const labels = await app.evaluate(({ app }) => app.testLabels());
    assert.deepEqual(
      labels.map((site) => site.host),
      [first.host, second.host],
    );
    assert.deepEqual(
      labels.map((site) => site.name),
      ['Art school', 'Art school'],
    );
    const quick = await openTool(app, initialWindow, 'quick-open');
    await expect(quick.locator('#name')).toContainText(second.host);
    const page = await open(app, initialWindow, first.href);
    const win = await siteWindow(app, page);
    assert.equal(await win.evaluate((w) => w.getTitle()), 'Art school · ' + first.host);
  });
}

export async function checkCourseLists(app, initialWindow, origin) {
  const now = Date.now();
  const rows = Array.from({ length: 1251 }, () => ({
    enrolmentId: randomUUID(),
    dueAt: null,
    course: { id: randomUUID() },
    state: 'not_started',
    available: true,
  }));
  rows.at(-1).dueAt = new Date(now + 86400000).toISOString();
  await verifyPages({ app, initialWindow, origin, rows, now });
}
async function verifyPages({ app, initialWindow, origin, rows, now }) {
  const notices = [];
  for (const path of ['/learner', '/courses']) {
    await open(app, initialWindow, origin + path);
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
