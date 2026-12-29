import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { watchAccount } from '../account.mjs';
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

function fixture() {
  const state = { page: home, cookie: home, urls: [], notices: [], change() {} };
  const cookies = Object.assign(new EventEmitter(), {
    get: async () => [{ value: state.cookie }],
  });
  const fetch = async (url) => {
    state.urls.push(url);
    return {
      ok: true,
      json: async () => {
        state.change();
        return { items: [lesson] };
      },
    };
  };
  const page = {
    isDestroyed: () => false,
    isLoadingMainFrame: () => false,
    getURL: () => address,
    getTitle: () => 'Home · First school',
    executeJavaScriptInIsolatedWorld: async (_, [script]) =>
      runInNewContext(script.code, {
        localStorage: { getItem: () => state.page },
        AbortSignal: { timeout() {} },
        fetch,
      }),
  };
  const site = {
    data: { address, homeId: home, id: home, alarms: [], options },
    session: { cookies },
    window: { webContents: page, isDestroyed: () => false },
  };
  const monitor = monitorFor(site, state, fetch);
  watchAccount(Object.assign(site, { monitor }));
  return { state, site, monitor, cookies };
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
