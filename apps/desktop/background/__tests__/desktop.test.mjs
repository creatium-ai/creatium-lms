/* global Response, URL */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { app, nativeImage, dialog, handlers, session } from './electron.mjs';
import { newSite } from '../store.mjs';
import { watchName } from '../../site-name.mjs';
import { firstLoad } from '../../chrome/start.mjs';
import { guardUnloads } from '../../unload.mjs';

const hooks = registerHooks({
  resolve(name, context, next) {
    return name === 'electron'
      ? { shortCircuit: true, url: import.meta.resolve('./electron.mjs') }
      : next(name, context);
  },
});
const { applyBrand, refreshBrand } = await import('../../identity.mjs');
const { barState } = await import('../../chrome/bar.mjs');
const { Background } = await import('../desktop.mjs');
const { loadSite } = await import('../../windows.mjs');
hooks.deregister();

const address = 'https://learn.example/admin';
const tool = 'https://lesson.example';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'desktop-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'background.json');
  const start = () => {
    const background = new Background(
      () => {},
      () => {},
    );
    background.startTray = () => {};
    background.start(file);
    return background;
  };
  return { file, start, saved: () => JSON.parse(readFileSync(file, 'utf8')) };
}

test('a removed company shortcut never launches the active company', (t) => {
  const { file, start } = fixture(t);
  const active = newSite(address);
  const other = newSite('https://learn.example/other');
  writeFileSync(file, JSON.stringify({ sites: [active, other], active: address }));
  const bg = start();
  const opened = [];
  bg.connect = async (home) => {
    opened.push(home);
  };
  process.argv.push('--lms-id=' + newSite(address).partition);
  t.after(() => {
    process.argv.pop();
  });
  bg.launch(address);
  assert.deepEqual(opened, []);
  const launch = (args) => app.emit('second-instance', {}, args);
  launch(['--lms-id=' + newSite(address).partition]);
  launch(['--lms-id=removed']);
  assert.deepEqual(opened, []);
  launch(['--lms-id=' + other.partition]);
  launch([]);
  assert.deepEqual(opened, [other.address, address]);
});

test('a company shortcut returns a switched window home and respects Stay', async (t) => {
  const { file, start } = fixture(t);
  const home = newSite('https://learn.example/first');
  const homeId = newSite(address).partition;
  const other = newSite(address).partition;
  writeFileSync(file, JSON.stringify({ sites: [{ ...home, homeId, id: other }] }));
  const bg = start();
  bg.launch();
  const site = bg.active();
  let current = other;
  let leave = false;
  let questions = 0;
  const page = Object.assign(new EventEmitter(), {
    getURL: () => 'https://learn.example/courses',
    getTitle: () => 'Courses · School',
    isLoadingMainFrame: () => false,
    executeJavaScriptInIsolatedWorld: async () => current,
  });
  const visits = [];
  site.window = {
    webContents: page,
    isDestroyed: () => false,
    async loadURL(url) {
      let allowed = false;
      page.emit('will-prevent-unload', { preventDefault: () => (allowed = true) });
      if (!allowed) {
        throw new Error('Stay');
      }
      visits.push(url);
      current = homeId;
    },
  };
  guardUnloads(new EventEmitter(), {
    showMessageBoxSync() {
      questions++;
      return Number(leave);
    },
  }).watch(site.window);
  const shortcut = async () => {
    app.emit('second-instance', {}, ['--lms-id=' + home.partition]);
    await setImmediate();
  };
  await shortcut();
  assert.deepEqual(visits, []);
  assert.equal(questions, 1);
  leave = true;
  await shortcut();
  await shortcut();
  assert.deepEqual(visits, [home.address]);
  assert.equal(questions, 2);
  delete site.data.homeId;
  Object.assign(site.data, { publicName: true, name: 'First school' });
  current = other;
  await shortcut();
  assert.deepEqual(visits, [home.address, home.address]);
});

test('a website switch controls the bar and window title across public look refreshes', async () => {
  const data = newSite('https://learn.example/first');
  let pageTitle = 'Home · First school';
  const page = Object.assign(new EventEmitter(), {
    getURL: () => 'https://learn.example/learner',
    getTitle: () => pageTitle,
    navigationHistory: { canGoBack: () => false, canGoForward: () => false },
    isLoadingMainFrame: () => false,
  });
  let title;
  const win = {
    webContents: page,
    isDestroyed: () => false,
    setTitle: (value) => (title = value),
    setIcon() {},
  };
  const site = { data, window: win, file: 'unused', label: () => data.name };
  const bg = { store: { remember() {} }, changed: () => applyBrand(site), addresses: () => [] };
  const refresh = () => refreshBrand(site, bg, async () => Response.json({ name: 'First school' }));
  await refresh();
  watchName(win, data, bg.changed);
  const bar = () => barState(page, site, bg).name;
  assert.equal(bar(), 'First school');
  pageTitle = 'Courses · Second school';
  page.emit('page-title-updated');
  assert.equal(bar(), 'Second school');
  await refresh();
  applyBrand(site);
  assert.equal(bar(), 'Second school');
  assert.equal(title, 'Second school · learn.example');
  assert.equal(data.name, 'First school');
  pageTitle = 'Courses';
  page.emit('did-finish-load');
  assert.equal(bar(), 'learn.example');
  assert.equal(title, 'learn.example');
});

test('removal records the partition before cleanup and retries until a restart succeeds', async (t) => {
  const { file, start, saved } = fixture(t);
  const site = newSite(address);
  writeFileSync(file, JSON.stringify({ sites: [site], active: address }));
  const calls = [];
  let fail = true;
  t.mock.method(session, 'fromPartition', (name) => ({
    cookies: new EventEmitter(),
    closeAllConnections: async () => calls.push(name),
    clearData: async () => {
      assert.deepEqual(saved().sites, []);
      assert.equal(saved().active, undefined);
      assert.deepEqual(saved().pendingDeletion, [site.partition]);
      if (fail) {
        throw new Error('Busy');
      }
    },
    clearAuthCache: async () => calls.push('cleared'),
  }));
  await assert.rejects(start().remove(address), /Busy/);
  start();
  await setImmediate();
  assert.deepEqual(saved().pendingDeletion, [site.partition]);
  fail = false;
  start();
  await setImmediate();
  assert.equal(saved().pendingDeletion, undefined);
  start();
  await setImmediate();
  assert.deepEqual(calls, [...Array(3).fill('persist:lms-' + site.partition), 'cleared']);
});

test('a failed removal write keeps the saved site attached', async (t) => {
  const { file, start } = fixture(t);
  writeFileSync(file, JSON.stringify({ sites: [newSite(address)] }));
  const background = start();
  writeFileSync(file, '{}');
  await assert.rejects(background.remove(address), /changed on disk/);
  assert.deepEqual(background.addresses(), [address]);
  assert.equal(background.labels()[0].address, address);
});

test('attachment, title changes and focus survive read-only settings and failed writes', async (t) => {
  const warn = t.mock.method(dialog, 'showMessageBox');
  for (const readOnly of [true, false]) {
    const { file, start } = fixture(t);
    if (readOnly) {
      mkdirSync(file);
    }
    const background = start();
    if (!readOnly) {
      writeFileSync(file, '{}');
    }
    const commit = t.mock.method(background.store, 'commit');
    const home = 'https://learn.example/learner';
    const win = Object.assign(new EventEmitter(), {
      webContents: Object.assign(new EventEmitter(), {
        getURL: () => home,
        getTitle: () => 'Home · School',
      }),
      isDestroyed: () => true,
      setTitle() {},
    });
    background.prepare(home);
    const site = background.attach(win, home);
    assert.equal(site.data.name, 'School');
    win.emit('focus');
    assert.equal(site.window, win);
    assert.equal(background.active(), site);
    if (readOnly) {
      await site.monitor.tick();
      assert.equal(commit.mock.callCount(), 0);
    }
  }
  assert.equal(warn.mock.callCount(), 1);
});

test('Settings shows and changes only the chosen tool and device', async (t) => {
  const { file, start, saved } = fixture(t);
  const devices = { camera: true };
  const toolDevices = { [tool]: { camera: true, microphone: false } };
  writeFileSync(file, JSON.stringify({ sites: [{ ...newSite(address), devices, toolDevices }] }));
  const { webContents: sender } = start().settings();
  const event = { sender, senderFrame: sender.mainFrame };
  const data = handlers.get('desktop-preferences')(event);
  assert.deepEqual(data.addresses[0].toolDevices, toolDevices);
  const ask = t.mock.method(dialog, 'showMessageBox');
  await handlers.get('desktop-device')(event, address, 'camera', tool);
  assert.equal(ask.mock.calls[0].arguments[1].detail, tool);
  assert.deepEqual(saved().sites[0].devices, devices);
  assert.deepEqual(saved().sites[0].toolDevices[tool], { camera: false, microphone: false });
  ask.mock.mockImplementationOnce(async () => ({ response: 1 }));
  await handlers.get('desktop-device')(event, address, 'microphone', tool);
  assert.deepEqual(saved().sites[0].toolDevices[tool], { camera: false, microphone: true });
  ask.mock.mockImplementationOnce(async () => ({ response: 2 }));
  await handlers.get('desktop-device')(event, address, 'camera', tool);
  assert.deepEqual(saved().sites[0].toolDevices[tool], { microphone: true });
  assert.deepEqual(saved().sites[0].devices, devices);
});

test('HTTP errors offer a retry while a lost connection stays offline', async () => {
  for (const status of [400, 404, 500, 503, 0]) {
    const page = Object.assign(new EventEmitter(), {
      session: { webRequest: { onBeforeRequest() {} } },
      setWindowOpenHandler() {},
      getURL: () => address,
      navigationHistory: { canGoBack: () => false, canGoForward: () => false },
      isLoadingMainFrame: () => false,
      getTitle: () => '',
    });
    let calls = 0;
    const win = {
      webContents: page,
      isDestroyed: () => false,
      isFocused: () => false,
      setTitle() {},
      async loadURL(url) {
        calls++;
        if (!status && calls === 1) {
          throw new Error('No connection');
        }
        page.emit('did-navigate', {}, url, calls === 1 ? status : 200);
      },
    };
    const site = { window: win, data: { address }, label: () => 'School', refreshBar() {} };
    assert.equal(await firstLoad(site, loadSite, () => {}), false);
    const state = barState(page, site, { addresses: () => [address] });
    assert.equal(state.phase, status ? 'error' : 'offline');
    assert.equal(state.message, status ? 'This page could not be opened' : 'You’re offline');

    assert.equal(state.reload, false);
    site.retry();
    assert.equal(await site.opening, true);
    assert.equal(calls, 2);
    page.emit('destroyed');
  }
});

test('initial loading accepts only an authorized hosted redirect', async () => {
  const hosted = 'https://accounts.example/login';
  for (const authorized of [true, false]) {
    let request;
    const page = Object.assign(new EventEmitter(), {
      session: { webRequest: { onBeforeRequest: (_filter, handler) => (request = handler) } },
      setWindowOpenHandler() {},
      getURL: () => hosted,
    });
    const win = {
      webContents: page,
      isDestroyed: () => false,
      setTitle() {},
      async loadURL() {
        if (authorized) {
          request({ url: 'https://learn.example/auth/sign-in', method: 'GET' }, () => {});
          page.emit('will-redirect', { url: hosted, isMainFrame: true });
        }
        page.emit('did-navigate', {}, hosted, 200);
      },
    };
    try {
      assert.equal(await loadSite(win, address), authorized ? 'ready' : 'offline');
    } finally {
      page.emit('destroyed');
    }
  }
});

test('old profiles open the last saved company, with switching and removal only for multiple sites', async (t) => {
  const { file, start, saved } = fixture(t);
  const one = newSite('https://learn.example/acme');
  const two = newSite('https://learn.example/acme-west');
  t.mock.method(session, 'fromPartition', () => ({
    cookies: new EventEmitter(),
    closeAllConnections: async () => {},
    clearData: async () => {},
    clearAuthCache: async () => {},
  }));
  writeFileSync(file, JSON.stringify({ sites: [one, two], active: two.address }));
  const bg = start();
  const opened = [];
  bg.connect = async (address) => {
    opened.push(address);
  };
  bg.launch();
  assert.deepEqual(opened, [two.address]);
  const page = {
    getURL: () => two.address,
    getTitle: () => 'Home',
    navigationHistory: { canGoBack: () => false, canGoForward: () => false },
    isLoadingMainFrame: () => false,
  };
  const state = () => barState(page, bg.active(), bg);
  assert.ok(state().multiple);
  const { webContents: sender } = bg.settings('sites');
  const event = { sender, senderFrame: sender.mainFrame };
  const remove = (address) => handlers.get('desktop-remove')(event, address);
  await remove(one.address);
  assert.equal(state().multiple, false);
  await remove(two.address);
  assert.deepEqual(bg.addresses(), [two.address]);
  assert.deepEqual(saved().sites, [two]);
  assert.equal(bg.active().data.partition, two.partition);
});

test('the public icon refreshes by version, survives offline restarts and clears on removal', async (t) => {
  const { file } = fixture(t);
  const png = readFileSync(new URL('../../background/book-dark.png', import.meta.url));
  const image = {
    isEmpty: () => false,
    toPNG: () => png,
    toDataURL: () => 'data:image/png;base64,' + png.toString('base64'),
  };
  Object.assign(app, { getPath: () => file + '.icons' });
  Object.assign(nativeImage, { createFromBuffer: () => image });
  const data = newSite('https://learn.example/acme');
  const win = {
    webContents: { getURL: () => data.address, getTitle: () => 'Home' },
    isDestroyed: () => false,
    setTitle() {},
    setIcon() {},
  };
  const site = { data, window: win };
  const background = { store: { remember() {} }, changed: () => applyBrand(site) };
  const base = '/learner-api/companies/acme/icon?v=';
  let icon = base + data.partition;
  const fetcher = async (url) =>
    url.endsWith('/look')
      ? Response.json({ name: 'Acme', icon })
      : new Response(png, { headers: { 'Content-Type': 'image/png' } });
  let decoded = 0;
  const convert = async () => {
    decoded++;
    return png;
  };
  applyBrand(site);
  await refreshBrand(site, background, fetcher, convert);
  assert.equal(data.name, 'Acme');
  assert.equal(site.picture, image.toDataURL());
  await refreshBrand(site, background, fetcher, convert);
  assert.equal(decoded, 1);
  icon = base + newSite(address).partition;
  await refreshBrand(site, background, fetcher, convert);
  assert.equal(decoded, 2);
  const restored = { data, window: win };
  applyBrand(restored);
  assert.equal(restored.picture, image.toDataURL());
  await refreshBrand(
    site,
    background,
    async () => {
      throw new Error('offline');
    },
    convert,
  );
  assert.equal(site.picture, image.toDataURL());
  icon = null;
  await refreshBrand(site, background, fetcher, convert);
  assert.equal(site.picture, undefined);
});
