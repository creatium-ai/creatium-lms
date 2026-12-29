import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { newSite } from '../store.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { dialog, handlers, session } from './electron.mjs';
import { address, barState, fixture } from './desktop-fixture.mjs';

const tool = 'https://lesson.example';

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
