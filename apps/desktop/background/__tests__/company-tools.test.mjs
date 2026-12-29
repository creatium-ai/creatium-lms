import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { URLSearchParams } from 'node:url';
import { runInNewContext } from 'node:vm';
import { BrowserWindow, Menu, screen } from './electron.mjs';
import { newSite } from '../store.mjs';
import { guardUnloads } from '../../unload.mjs';
import { attachBar, attachQuick, Background, show, subscription } from './desktop-fixture.mjs';

const origin = 'https://learn.example';
const first = newSite(origin + '/first').partition;
const second = newSite(origin + '/second').partition;

function learner() {
  const win = new BrowserWindow();
  const state = { id: second, cookies: [], requests: [], status: 200, name: 'Second school' };
  const cookies = Object.assign(new EventEmitter(), { get: async () => state.cookies });
  Object.assign(win, { isDestroyed: () => false });
  Object.assign(win.webContents, {
    session: { cookies },
    getURL: () => origin + '/courses',
    getTitle: () => 'Courses · ' + state.name,
    isLoadingMainFrame: () => false,
    executeJavaScriptInIsolatedWorld: async (_, [script]) =>
      runInNewContext(script.code, {
        document: { title: 'Courses · ' + state.name },
        location: { origin },
        localStorage: { getItem: () => state.id },
        AbortSignal: globalThis.AbortSignal,
        AbortController: globalThis.AbortController,
        URLSearchParams,
        fetch: async (url, options) => {
          state.requests.push([url, options.method]);
          const course = { id: first, title: 'Field notes' };
          const body = { since: null, items: [{ course, available: true }] };
          return { ok: state.status === 200, status: state.status, json: () => body };
        },
      }),
  });
  const data = {
    address: origin + '/first',
    homeId: first,
    publicName: true,
    name: 'First school',
  };
  return { state, win, site: { window: win, data, label: () => data.name } };
}

test('Calendar checks the page with the server before naming it or saving an event', async () => {
  const { state, site } = learner();
  const calendar = subscription(new BrowserWindow(), site);
  assert.equal(await calendar.ready, 'Second school');
  assert.deepEqual(state.requests, [['/learner-api/me/calendar-link?lms=' + second, 'GET']]);
  assert.equal(await calendar.link.act('read'), 'new');
  state.status = 409;
  assert.equal(await calendar.current(), false);
  assert.equal(await calendar.link.act('make'), 'window');
  assert.ok(state.requests.every(([, method]) => method === 'GET'));
});

test('Calendar rechecks a cookie that appears during a server check', async () => {
  const { win, site, state } = learner();
  const get = win.webContents.session.cookies.get;
  win.webContents.session.cookies.get = async () => {
    const cookies = await get();
    state.cookies = [{ value: first }];
    return cookies;
  };
  assert.equal(await subscription(new BrowserWindow(), site).ready, undefined);
});

test('Calendar refuses a conflicting cookie or an unconfirmed page', async () => {
  for (const cookies of [[{ value: first }], [], [{ value: 'broken' }]]) {
    const { state, site } = learner();
    Object.assign(state, { cookies, status: 409 });
    const calendar = subscription(new BrowserWindow(), site);
    assert.equal(await calendar.ready, undefined);
    assert.equal(await calendar.current(), false);
    assert.equal(state.requests.length, cookies.length ? 0 : 1);
  }
});

function switchedWindow(site) {
  const { win, state } = learner();
  site.window = win;
  const visits = [];
  let questions = 0;
  guardUnloads(new EventEmitter(), {
    showMessageBoxSync(owner, options) {
      assert.equal(owner, win);
      assert.deepEqual(options.buttons, ['Stay', 'Leave']);
      return questions++;
    },
  }).watch(win);
  const loadURL = async (url) => {
    let leave = false;
    win.webContents.emit('will-prevent-unload', { preventDefault: () => (leave = true) });
    if (!leave) {
      throw new Error('Stay');
    }
    visits.push(url);
    state.id = first;
  };
  Object.assign(win, { loadURL });
  return { visits, questions: () => questions };
}

test('choosing another saved company returns its switched window home only after Leave', async () => {
  const opened = [];
  const bg = new Background((address) => {
    opened.push(address);
  });
  bg.startTray = () => {};
  bg.start(null);
  const targets = ['first', 'second'].map((path) => newSite(origin + '/' + path));
  targets[0].homeId = first;
  targets[0].name = targets[1].name = 'School';
  bg.data.sites.push(...targets);
  targets.forEach((data) => bg.track(data));
  const target = bg.find(targets[0].address);
  const { questions, visits } = switchedWindow(target);
  const source = bg.find(targets[1].address);
  const win = new BrowserWindow();
  source.window = win;
  const sender = win.webContents;
  /** @type {any} */
  let action;
  /** @type {any} */
  let menu;
  Object.assign(sender, {
    getURL: () => '',
    ipc: { handle: (_, handler) => (action = handler) },
  });
  Menu.buildFromTemplate = (items) => ({ popup: () => (menu = items) });
  await attachBar(win, source, bg);
  action({ sender, senderFrame: sender.mainFrame }, 'switch');
  for (const { address } of targets) {
    assert.ok(menu.some(({ label }) => label === 'School (' + address + ')'));
  }
  const choose = menu.find((item) => !item.checked).click;
  await choose();
  assert.equal(questions(), 1);
  assert.deepEqual(visits, []);
  await choose();
  assert.deepEqual(opened, [target.data.address, target.data.address]);
  assert.deepEqual(visits, [target.data.address]);
  assert.equal(questions(), 2);
});

function quickPanel(t) {
  const labels = [];
  const actions = {};
  const prototype = BrowserWindow.prototype;
  Object.assign(prototype, { setBounds() {}, hide() {}, isDestroyed: () => false });
  t.mock.method(prototype, 'setMenuBarVisibility', function () {
    Object.assign(this.webContents, {
      ipc: {
        handle: (key, handler) => {
          const sender = this.webContents;
          actions[key] = (...args) => handler({ sender, senderFrame: sender.mainFrame }, ...args);
        },
      },
      isLoadingMainFrame: () => false,
      send: (_, label) => labels.push(label),
    });
  });
  Object.assign(screen, {
    getCursorScreenPoint: () => ({}),
    getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 900, height: 700 } }),
  });
  return { labels, actions };
}

test('Quick open accepts a shared name and still checks the company cookie', async (t) => {
  const { win, site, state } = learner();
  const { labels, actions } = quickPanel(t);
  attachQuick(win, site);
  show(win);
  assert.equal(labels.at(-1), 'Second school');
  assert.equal((await actions.find('')).rows[0].title, 'Field notes');
  state.name = 'First school';
  win.webContents.emit('page-title-updated');
  assert.equal(labels.at(-1), null);
  show(win);
  assert.equal(labels.at(-1), 'First school');
  assert.equal((await actions.find('')).rows[0].title, 'Field notes');
  state.id = first;
  state.cookies = [{ value: second }];
  assert.equal(await actions.find(''), null);
  state.cookies = [];
  assert.equal((await actions.find('')).rows[0].title, 'Field notes');
  const visits = [];
  Object.assign(win, { loadURL: async (url) => visits.push(url) });
  actions.signIn();
  assert.deepEqual(visits, [site.data.address]);
});
