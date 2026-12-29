import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { firstId, secondId, courseReads } from './recovery.mjs';
import { openTool } from '../../__tests__/settings.mjs';
import { URL } from 'node:url';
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

export async function checkReminder(app, page, handle) {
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
  await checkAccess({ handle, now, page, send, row });
}
async function checkAccess({ handle, now, page, send, row }) {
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

  await checkLogin({ handle, page, send, row, tick });
}
async function checkLogin({ handle, page, send, row, tick }) {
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
