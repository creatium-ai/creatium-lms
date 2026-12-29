import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { BrowserWindow, handlers, screen } from './electron.mjs';
import { DEFAULTS } from '../../reminders/policy.mjs';
import { openSaved, returnHome } from '../open.mjs';

const hooks = registerHooks({
  resolve(name, context, next) {
    return name === 'electron'
      ? { shortCircuit: true, url: import.meta.resolve('./electron.mjs') }
      : next(name, context);
  },
});
const { preferences } = await import('../preferences.mjs');
const { registerPanels, today } = await import('../panels.mjs');
const { trackSite } = await import('../track.mjs');
hooks.deregister();
registerPanels();

const home = '65a86b38-2a1a-451d-988b-0ea7431f39e0';
const other = '92e82ca8-98d9-435e-a496-4d0bd7e45bf0';
const address = 'https://learn.example/learner';
const switchHome = 'https://learn.example/account/lms/open?id=' + home;
const name = 'First school';
const options = { ...DEFAULTS, enabled: true, quiet: false };
const lesson = {
  course: { id: other, title: 'Field notes' },
  enrolmentId: home,
  state: 'in_progress',
  available: true,
  dueAt: new Date(Date.now() + 86400000).toISOString(),
};

function fixture() {
  const state = { id: other, leave: false, visits: [], questions: 0 };
  const cookies = Object.assign(new EventEmitter(), { get: async () => [{ value: state.id }] });
  const page = Object.assign(new EventEmitter(), {
    getURL: () => address,
    getTitle: () => 'Courses · First school',
    isDestroyed: () => false,
    isLoadingMainFrame: () => false,
    executeJavaScriptInIsolatedWorld: async () => state.id,
  });
  const window = {
    webContents: page,
    isDestroyed: () => false,
    async loadURL(url, init) {
      if (url === switchHome) {
        state.questions++;
        if (!state.leave) {
          throw new Error('Stay');
        }
        state.id = home;
      }
      state.visits.push([url, init?.extraHeaders]);
    },
  };
  const data = { address, homeId: home, id: home, name, alarms: [], options };
  const site = { window, data, session: { cookies }, label: () => name, monitor: undefined };
  attach(site);
  return { state, site };
}

function attach(site) {
  const { data, window } = site;
  const sites = new Map([[address, site]]);
  trackSite(site, {
    data: { sites: [data] },
    store: { commit() {} },
    badge() {},
    openHome: () => returnHome(site, window),
    open: (_, route, id) => openSaved(sites, site, route, { connect() {} }, id),
  });
}

function panels(t) {
  let sender;
  const load = BrowserWindow.prototype.loadFile;
  t.mock.method(BrowserWindow.prototype, 'loadFile', function (file) {
    sender = this.webContents;
    return load.call(this, file);
  });
  Object.assign(BrowserWindow.prototype, {
    isDestroyed: () => false,
    isFocusable: () => false,
    setSize() {},
    close: BrowserWindow.prototype.destroy,
  });
  Object.assign(screen, {
    getCursorScreenPoint: () => ({}),
    getDisplayNearestPoint: () => ({ workArea: { width: 900, height: 700 } }),
  });
  return (channel, ...args) => {
    return handlers.get(channel)({ sender, senderFrame: sender.mainFrame }, ...args);
  };
}

test('Today closes on blur or Escape after the reminder dialog closes', async (t) => {
  panels(t);
  const { site } = fixture();
  today(site, { width: 20 });
  site.today.emit('blur');
  assert.equal(site.today, undefined);
  today(site, { width: 20 });
  const dialog = { open: true, addEventListener() {} };
  const window = { close: () => site.today.close(), onkeydown: undefined };
  const document = { querySelector: () => dialog };
  class ResizeObserver {
    observe() {}
  }
  Object.assign(globalThis, { window, document, ResizeObserver });
  t.after(() => ['window', 'document', 'ResizeObserver'].forEach((key) => delete globalThis[key]));
  await import('../../today/size.js');
  site.today.webContents.emit('before-input-event', {}, { type: 'keyDown', key: 'Escape' });
  window.onkeydown({ key: 'Escape' });
  assert.ok(site.today);
  dialog.open = false;
  window.onkeydown({ key: 'Escape' });
  assert.equal(site.today, undefined);
});

test('Today switches a shared learner address by ID after Leave', async (t) => {
  const invoke = panels(t);
  const { state, site } = fixture();
  site.monitor.list = () => assert.fail('Unexpected course read');
  today(site);
  assert.deepEqual(await invoke('today-list'), { name, away: true });
  await invoke('today-home');
  assert.equal(state.questions, 1);
  assert.deepEqual(state.visits, []);
  state.leave = true;
  await invoke('today-home');
  assert.deepEqual(state.visits, [[switchHome, undefined]]);
});

test("belongs to the app's own company", async (t) => {
  const invoke = panels(t);
  const { state, site } = fixture();
  const show = preferences({ active: () => site, labels: () => [site] });
  show('notifications');
  assert.deepEqual(await invoke('get-reminders'), { name, away: true });
  await invoke('save-reminders', DEFAULTS);
  assert.equal(site.data.options.enabled, true);
  state.leave = true;
  await invoke('reminders-home');
  assert.deepEqual(state.visits, [[switchHome, undefined]]);
  assert.deepEqual((await invoke('get-reminders')).options, options);
});

test("belongs to the app's own company", async (t) => {
  const invoke = panels(t);
  const { state, site } = fixture();
  const { monitor } = site;
  monitor.actions.power = () => ({});
  monitor.actions.read = async () => ({ id: state.id, items: [lesson] });
  state.id = home;
  await monitor.refresh();
  const notice = invoke('notice-text');
  assert.equal(notice.name, name);
  assert.equal(notice.body, name);
  assert.match(notice.title, /Field notes/);
  state.id = other;
  state.leave = true;
  invoke('notice-open');
  await setImmediate();
  assert.deepEqual(state.visits, [
    [switchHome, undefined],
    ['https://learn.example/courses/' + other, 'x-lms-page-company: ' + home + '\r\n'],
  ]);
});

test('Today shows the name confirmed by its first course read', async (t) => {
  const invoke = panels(t);
  const { site, state } = fixture();
  state.id = home;
  site.data.name = 'Your LMS';
  site.label = () => site.data.name;
  site.monitor.list = async () => {
    site.data.name = name;
    return [];
  };
  today(site);
  assert.equal((await invoke('today-list')).name, name);
});

test('Today can return home when only the session has switched', async (t) => {
  const invoke = panels(t);
  const { site, state } = fixture();
  state.id = home;
  site.session.cookies.get = async () => [{ value: other }];
  today(site);
  assert.deepEqual(await invoke('today-list'), { name, away: true });
  await invoke('today-home');
  assert.equal(state.questions, 1);
  assert.deepEqual(state.visits, []);
});
