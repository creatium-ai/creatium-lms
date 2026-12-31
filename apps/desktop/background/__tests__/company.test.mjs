import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { watchWindow } from '../account.mjs';
import { restore } from '../restore.mjs';
import { address, fixture, home, lesson, membership, options, other } from './company-fixture.mjs';
import { homeUrl } from '../company.mjs';
import { away } from '../reader.mjs';

function firstVisit() {
  const visit = fixture();
  delete visit.site.data.homeId;
  delete visit.site.data.id;
  return visit;
}

test('keeps a profile to its own company on learner and admin pages', async () => {
  for (const path of ['/learner', '/admin/people']) {
    for (const automatic of [true, false]) {
      const { state, site, monitor } = firstVisit();
      state.url = 'https://learn.example' + path;
      state.page = state.cookie = other;
      state.memberships = [membership(other, 'learn.example/second')];
      const before = globalThis.structuredClone(site.data);
      assert.equal(await monitor.refresh(automatic), null);
      assert.deepEqual(site.data, before);
      assert.deepEqual(state.notices, []);
      state.memberships.push(membership(home, 'learn.example/first'));
      assert.equal(await monitor.refresh(automatic), null);
      assert.deepEqual(site.data, before);
    }
  }
});

test('retries an unavailable or ambiguous company lookup on the next read', async () => {
  const { state, site, monitor } = firstVisit();
  const before = globalThis.structuredClone(site.data);
  state.offline = true;
  assert.equal(await monitor.list(), null);
  assert.deepEqual(site.data, before);
  state.offline = false;
  state.memberships.push(membership(other, 'learn.example/first'));
  assert.equal(await monitor.refresh(true), null);
  assert.deepEqual(site.data, before);
  state.memberships.pop();
  assert.equal((await monitor.refresh(true)).id, home);
  assert.equal(site.data.homeId, home);
  assert.equal((await monitor.list())[0].title, lesson.course.title);
  assert.equal(state.lookups.length, 3);
  assert.ok(
    state.lookups.every((init) => init.credentials === 'same-origin' && init.redirect === 'error'),
  );
});

test('sets aside a company check if the page changes during the lookup', async () => {
  const { state, site, monitor } = firstVisit();
  state.onLookup = () => (state.page = other);
  assert.equal(await monitor.refresh(true), null);
  assert.equal(site.data.homeId, undefined);
  assert.equal(site.data.rows, undefined);
});

test('uses the signed-in company name for Today and reminders', async () => {
  for (const path of ['/learner', '/admin']) {
    const { site, state, monitor } = firstVisit();
    site.data.name = 'Your LMS';
    if (path === '/learner') {
      Object.assign(site.data, { publicName: true, name: 'First school' });
      state.title = 'Home · Previous school';
    }
    state.url = 'https://learn.example' + path;
    assert.equal(await away(site), false);
    assert.equal((await monitor.list())?.[0].title, lesson.course.title);
    assert.equal(site.data.name, 'First school');
    assert.equal(await monitor.save(options), undefined);
    assert.equal(site.data.homeId, home);
  }
});

test("belongs to the app's own company", async () => {
  for (const automatic of [true, false]) {
    for (const key of ['page', 'cookie']) {
      const { state, monitor } = fixture();
      state[key] = other;
      assert.equal(await monitor.refresh(automatic), null);
      assert.deepEqual(state.urls, []);
      assert.deepEqual(state.notices, []);
    }
  }
});

test("belongs to the app's own company", async () => {
  for (const automatic of [true, false]) {
    for (const key of ['page', 'cookie']) {
      const { state, monitor } = fixture();
      state.change = () => (state[key] = other);
      assert.equal(await monitor.refresh(automatic), null);
      assert.equal(state.urls.length, 1);
      assert.ok(state.urls[0].endsWith('?lms=' + home));
      assert.deepEqual(monitor.site.rows ?? [], []);
      assert.deepEqual(state.notices, []);
    }
  }
});

test("belongs to the app's own company", async () => {
  const { state, monitor, cookies } = fixture();
  await monitor.choose(home, Date.now() + 60000);
  const saved = JSON.stringify(monitor.site);
  state.page = state.cookie = other;
  const cookie = { domain: 'learn.example', path: '/', name: 'lms_company', value: other };
  cookies.emit('changed', {}, cookie, 'explicit', false);
  assert.equal(await monitor.list(), null);
  assert.equal(await monitor.choose(home), false);
  assert.equal(state.urls.length, 1);
  assert.equal(JSON.stringify(monitor.site), saved);
  state.page = state.cookie = home;
  cookies.emit('changed', {}, { ...cookie, value: home }, 'explicit', false);
  assert.equal((await monitor.list())[0].reminder, monitor.site.alarms[0].at);
});

test("belongs to the app's own company", async () => {
  const { state, monitor, cookies } = fixture();
  state.change = () => {
    for (const value of [other, home]) {
      state.page = state.cookie = value;
      const cookie = { domain: 'learn.example', path: '/', name: 'lms_company', value };
      cookies.emit('changed', {}, cookie, 'explicit', false);
    }
  };
  assert.equal(await monitor.list(), null);
  assert.deepEqual(monitor.site.rows ?? [], []);
  assert.deepEqual(state.notices, []);
});

test("belongs to the app's own company", () => {
  const row = { ...lesson, enrolledAt: null, endsAt: null };
  const site = { address, homeId: home, partition: other, options, rows: [row] };
  for (const saved of [{ id: other }, { paused: { id: other, rows: [row] } }]) {
    const [data] = restore({ sites: [{ ...site, ...saved }] }).sites;
    assert.equal(data.id, undefined);
    assert.equal(data.paused, undefined);
    assert.equal(data.options?.enabled ?? false, false);
    assert.deepEqual(data.rows ?? [], []);
    assert.equal(data.homeId, home);
  }
});

test('Today and reminders work on both learner routes with or without a company cookie', async () => {
  for (const path of ['/learner', '/courses']) {
    for (const cookie of [home, undefined]) {
      const { state, site, monitor } = fixture();
      Object.assign(state, { cookie, url: 'https://learn.example' + path });
      Object.assign(site.data, { id: undefined, homeId: undefined });
      assert.equal((await monitor.list())?.[0].title, lesson.course.title);
      assert.equal(site.data.homeId, home);
      assert.equal(await monitor.choose(home, Date.now() + 60000), true);
      assert.equal((await monitor.refresh(true)).id, home);
      assert.equal(state.urls.length, 3);
      assert.ok(state.urls.every((url) => url.endsWith('?lms=' + home)));
    }
  }
});

test('a refused page cannot claim a home or sign out a saved learner', async () => {
  const { state, site, monitor } = fixture();
  Object.assign(state, { cookie: undefined, refused: true });
  Object.assign(site.data, { id: undefined, homeId: undefined });
  watchWindow(site);
  await setImmediate();
  assert.equal(await monitor.list(), null);
  assert.ok(state.urls.length);
  assert.equal(site.data.homeId, undefined);
  assert.equal(site.data.id, undefined);
  state.refused = false;
  site.window.webContents.emit('did-finish-load');
  await setImmediate();
  assert.equal(site.data.id, home);
  state.refused = true;
  const before = JSON.stringify(site.data);
  assert.equal(await monitor.list(), null);
  assert.equal(JSON.stringify(site.data), before);
});

test('only a successful request for the saved company restores background reminders', async () => {
  const { site, state, monitor } = fixture();
  delete site.window;
  delete state.cookie;
  state.refused = true;
  assert.equal(await monitor.refresh(true), null);
  assert.deepEqual(state.urls, ['https://learn.example/learner-api/me/courses?lms=' + home]);
  assert.deepEqual(state.notices, []);
  assert.equal(site.data.id, home);
  state.refused = false;
  assert.equal((await monitor.refresh(true)).id, home);
  assert.equal(state.notices.length, 1);
});

test('home is the company page itself, and a shared page switches by id only while signed in', () => {
  const site = 'https://learn.example';
  const homeId = '65a86b38-2a1a-451d-988b-0ea7431f39e0';
  const shared = { address: site + '/learner', homeId };
  assert.equal(homeUrl({ address: site + '/first', homeId }), site + '/first');
  assert.equal(homeUrl({ address: site + '/learners', homeId }), site + '/learners');
  assert.equal(homeUrl(shared), site + '/account/lms/open?id=' + homeId);
  assert.equal(homeUrl({ ...shared, address: site + '/' }), homeUrl(shared));
  assert.equal(homeUrl({ ...shared, signedOut: true }), shared.address);
  assert.equal(homeUrl({ address: shared.address }), shared.address);
});
