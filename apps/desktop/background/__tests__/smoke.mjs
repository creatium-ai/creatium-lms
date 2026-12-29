/* global localStorage */
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { profile, firstId, secondId, course, requests, server, launch, open } from './recovery.mjs';
import { mkdir, rm, readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { join } from 'node:path';
import { port } from '../../__tests__/runtime.mjs';
import { newSite } from '../store.mjs';
import { checkNames, checkCourseLists } from './names.mjs';
import { checkReminder } from './reminder.mjs';
import { checkSavedHome, checkQuickOpen } from './saved-home.mjs';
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
    await launch(text, async (app) => {
      assert.deepEqual(await app.evaluate(({ app }) => app.testLabels()), []);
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
  await launch(
    JSON.stringify({ sites: [home] }),
    async (app) => {
      requests.length = 0;
      await followLink(app, home.address, '/courses');
      await expect
        .poll(() => app.evaluate(({ dialog }) => dialog.messages))
        .toEqual(['Sign in to your LMS first.']);
      assert.deepEqual(requests, []);
    },
    true,
  );
  await launch('{"sites":[]}', (app, initialWindow) =>
    checkCourseLists(app, initialWindow, origin),
  );
  const one = { ...newSite(origin + '/one'), id: firstId };
  const two = { ...newSite(origin + '/two'), id: secondId };
  await launch(
    JSON.stringify({ sites: [one, two], active: two.address }),
    (app, initialWindow) => checkSavedHome(app, initialWindow, two),
    true,
  );
  const sites = [{ ...one, rows: true }, { ...one, address: origin + '/other' }, two];
  await launch(
    JSON.stringify({ sites }),
    async (app, initialWindow) => {
      const saved = await app.evaluate(({ app }) => app.testLabels());
      assert.deepEqual(
        saved.map((site) => site.address),
        [one.address, two.address],
      );
      const first = await open(app, initialWindow, one.address);
      const firstMonitor = await app.evaluateHandle(({ app }) => app.activeMonitor());
      await checkReminder(app, first, firstMonitor);
      await first.evaluate(() => localStorage.setItem('test', 'first'));
      const second = await open(app, initialWindow, two.address);
      assert.equal(await second.evaluate(() => localStorage.getItem('test')), null);
      await checkQuickOpen(app, firstMonitor, second);
      await checkLinks(app, first, one.address, origin);
    },
    true,
  );
} finally {
  server.close();
  server.closeAllConnections();
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
