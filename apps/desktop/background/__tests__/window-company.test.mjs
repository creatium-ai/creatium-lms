import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { app, BrowserWindow, dialog } from './electron.mjs';
import { address, fixture, home, lesson, other } from './company-fixture.mjs';
import { newSite } from '../store.mjs';
import { mount } from '../../chrome/page.mjs';

const hooks = registerHooks({
  resolve(name, context, next) {
    return name === 'electron'
      ? { shortCircuit: true, url: import.meta.resolve('./electron.mjs') }
      : next(name, context);
  },
});
const { Background } = await import('../desktop.mjs');
const { attachBar } = await import('../../chrome/bar.mjs');
hooks.deregister();

test('an explicit launch address returns a switched window to its verified company', async (t) => {
  t.after(() => app.removeAllListeners('second-instance'));
  const bg = new Background(() => {});
  bg.startTray = () => {};
  bg.start(null);
  const data = { ...newSite(address), homeId: home };
  bg.data.sites.push(data);
  bg.track(data);
  const { state, site } = fixture();
  state.page = state.cookie = other;
  const visits = [];
  site.window.loadURL = async (url) => visits.push(url);
  Object.assign(bg.find(address), { window: site.window, session: site.session });
  bg.launch(address);
  await setImmediate();
  assert.deepEqual(visits, [address]);
});

test('a saved address reopens its company and a new address is confirmed', async (t) => {
  const opened = [];
  const bg = new Background((value) => {
    opened.push(value);
  });
  bg.startTray = () => {};
  bg.start(null);
  const saved = { ...newSite(address), homeId: home };
  const active = newSite('https://learn.example/second');
  bg.data.sites.push(active, saved);
  bg.data.sites.forEach((site) => bg.track(site));
  bg.launch();
  const { state, site } = fixture();
  state.page = state.cookie = other;
  const visits = [];
  site.window.loadURL = async (url) => visits.push(url);
  Object.assign(bg.find(address), { window: site.window, session: site.session });
  const ask = t.mock.method(dialog, 'showMessageBox', async () => ({ response: 1 }));
  const setup = async (value) => {
    app.emit('second-instance', {}, ['yourlms://setup?site=' + encodeURIComponent(value)]);
    await setImmediate();
  };
  await setup(address);
  assert.equal(ask.mock.callCount(), 0);
  assert.deepEqual(visits, [address]);
  const next = 'https://learn.example/third';
  await setup(next);
  assert.equal(ask.mock.callCount(), 1);
  assert.deepEqual(opened, [active.address, address, next]);
});

async function bar() {
  const { state, site, cookies } = fixture();
  const win = new BrowserWindow();
  const page = site.window.webContents;
  const states = [];
  Object.assign(page, {
    navigationHistory: { canGoBack: () => false, canGoForward: () => false },
    focus() {},
  });
  Object.assign(win.webContents, {
    getURL: () => 'file:///bar.html',
    ipc: { handle() {} },
    send: (_, value) => states.push(value),
  });
  Object.assign(site.data, {
    name: 'First school',
    rows: [{ ...lesson, dueAt: new Date(Date.now() - 1000).toISOString() }],
  });
  site.label = () => site.data.name;
  Object.assign(win, {
    isDestroyed: () => false,
    getContentBounds: () => ({}),
    contentView: { addChildView() {} },
  });
  mount(
    win,
    { webContents: page, setBounds() {} },
    () => false,
    () => {},
  );
  Object.assign(site, { window: win });
  await attachBar(win, site, { addresses: () => [address] });
  const dot = async () => {
    await setImmediate();
    return states.at(-1).due;
  };
  const latest = async () => {
    await setImmediate();
    return states.at(-1);
  };
  return { state, site, page, cookies, dot, latest };
}

test('the overdue dot follows the company in the window', async () => {
  const { state, page, cookies, dot } = await bar();
  page.emit('did-stop-loading');
  assert.equal(await dot(), true);
  state.title = 'Home · Second school';
  page.emit('page-title-updated');
  assert.equal(await dot(), true);
  state.title = 'Home · First school';
  state.page = other;
  page.emit('did-navigate');
  assert.equal(await dot(), false);
  state.page = home;
  page.emit('did-navigate');
  assert.equal(await dot(), true);
  state.cookie = other;
  const cookie = { domain: 'learn.example', path: '/', name: 'lms_company', value: other };
  cookies.emit('changed', {}, cookie, 'explicit', false);
  assert.equal(await dot(), false);
});

test('search stays when the first course check fails after sign-in', async () => {
  const { site, page, cookies, latest } = await bar();
  delete site.data.id;
  const signedIn = async (found) => {
    cookies.get = async ({ name }) => (name === 'lms_refresh_token' ? found : []);
    page.emit('did-stop-loading');
    return (await latest()).signedIn;
  };
  assert.equal(await signedIn([]), false);
  assert.equal(await signedIn([{ name: 'lms_refresh_token' }]), true);
  site.data.signedOut = true;
  assert.equal(await signedIn([{ name: 'lms_refresh_token' }]), false);
});
