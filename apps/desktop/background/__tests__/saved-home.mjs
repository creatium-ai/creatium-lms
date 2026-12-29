/* global window */
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { firstId, profile, courseReads, requests } from './recovery.mjs';
import { openTool } from '../../__tests__/settings.mjs';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { nextSite, siteWindow } from '../../__tests__/runtime.mjs';
export async function checkSavedHome(app, initialWindow, site) {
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

  await openSavedHome(app, initialWindow, site);
}
async function openSavedHome(app, _initialWindow, site) {
  requests.length = 0;
  const opening = app.waitForEvent('window');
  await app.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('quick-open').click());
  const quick = await opening;
  const option = quick.getByRole('option');
  await expect(option.locator('strong')).toHaveText('Open');
  await quick.getByRole('combobox').fill('notes');
  await expect(option.locator('strong')).toHaveText('Open');
  assert.deepEqual(requests, []);
  const opened = nextSite(app, 15000);
  await option.click();
  const home = await opened;
  await expect(home).toHaveURL(site.address);
  await expect(home.getByRole('heading')).toHaveText('Course list');
  assert.equal(await home.evaluate(() => 'quick' in window), false);
  const win = await siteWindow(app, home);
  assert.ok(
    await app.evaluate(
      ({ session }, { win, partition }) =>
        win.contentView.children[0].webContents.session === session.fromPartition(partition),
      { win, partition: 'lms-' + site.partition },
    ),
  );
  assert.ok(!requests.some((url) => url.startsWith('/learner-api/me/')));
}

export async function checkQuickOpen(app, firstMonitor, second) {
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
