import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { setImmediate } from 'node:timers/promises';
import { watchAccount, watchWindow } from '../account.mjs';
import { Monitor } from '../monitor.mjs';
import { read } from '../reader.mjs';
import { restore } from '../restore.mjs';
import { DEFAULTS } from '../../reminders/policy.mjs';

const home = '65a86b38-2a1a-451d-988b-0ea7431f39e0';
const other = '92e82ca8-98d9-435e-a496-4d0bd7e45bf0';
const address = 'https://learn.example/first';
const options = { ...DEFAULTS, enabled: true, quiet: false };
const lesson = {
  course: { id: other, title: 'Field notes' },
  enrolmentId: home,
  state: 'in_progress',
  available: true,
  dueAt: new Date(Date.now() + 86400000).toISOString(),
};

function courses(state) {
  return async (url) => {
    state.urls.push(url);
    if (state.refused) {
      return { ok: false, status: 409 };
    }
    state.change();
    return { ok: true, json: () => ({ items: [lesson] }) };
  };
}

function fixture() {
  const state = { page: home, cookie: home, urls: [], notices: [], change() {} };
  const cookies = Object.assign(new EventEmitter(), {
    get: async () => (state.cookie === undefined ? [] : [{ value: state.cookie }]),
  });
  const fetch = courses(state);
  const page = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    isLoadingMainFrame: () => false,
    getURL: () => state.url ?? address,
    getTitle: () => 'Home · First school',
    executeJavaScriptInIsolatedWorld: async (_, [script]) =>
      runInNewContext(script.code, {
        localStorage: { getItem: () => state.page },
        AbortSignal: { timeout() {} },
        fetch,
      }),
  });
  const site = {
    data: { address, homeId: home, id: home, alarms: [], options },
    session: { cookies },
    window: { webContents: page, isDestroyed: () => false },
  };
  site.monitor = monitorFor(site, state, fetch);
  watchAccount(site);
  return { state, site, monitor: site.monitor, cookies };
}

function monitorFor(site, state, fetch) {
  return new Monitor(site.data, {
    read: (automatic) => read(site, automatic, (_, url) => fetch(url)),
    power: () => ({}),
    pause: () => 0,
    commit() {},
    close() {},
    show(title) {
      state.notices.push(title);
      return Object.assign(new EventEmitter(), { close() {} });
    },
  });
}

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
