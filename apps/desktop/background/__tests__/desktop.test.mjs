import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { dialog, handlers, session } from './electron.mjs';
import { newSite } from '../store.mjs';

const hooks = registerHooks({
  resolve(name, context, next) {
    return name === 'electron'
      ? { shortCircuit: true, url: import.meta.resolve('./electron.mjs') }
      : next(name, context);
  },
});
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
      assert.equal(await loadSite(win, address), authorized);
    } finally {
      page.emit('destroyed');
    }
  }
});
