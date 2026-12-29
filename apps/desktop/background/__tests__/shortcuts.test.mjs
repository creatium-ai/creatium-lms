import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { newSite } from '../store.mjs';
import process from 'node:process';
import { setImmediate } from 'node:timers/promises';
import { guardUnloads } from '../../unload.mjs';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { app, shell } from './electron.mjs';
const platform = process.platform;
Object.defineProperty(process, 'platform', { value: 'win32' });
Object.assign(app, { isPackaged: true });
const { address, fixture, updateIdentity } = await import('./desktop-fixture.mjs');
Object.defineProperty(process, 'platform', { value: platform });
Object.assign(app, { isPackaged: false });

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

test('Windows keeps working links until the profile saves, then retries the rename', (t) => {
  const { file, start, saved } = fixture(t);
  const data = { ...newSite(address), name: 'School' };
  writeFileSync(file, JSON.stringify({ sites: [data] }));
  const bg = start();
  const dir = dirname(file);
  Object.assign(app, { getPath: () => dir });
  Object.assign(shell, {
    readShortcutLink: (path) => JSON.parse(readFileSync(path, 'utf8')),
    writeShortcutLink(path, _, link) {
      writeFileSync(path, JSON.stringify(link));
      return true;
    },
  });
  const link = (name) => join(dir, name + ' (Your LMS Test).lnk');
  const sync = () => updateIdentity(bg, undefined, undefined);
  sync();
  assert.ok(existsSync(link('School')));
  const icon = bg.active().iconFile;
  writeFileSync(icon, 'cached');
  const previous = readFileSync(file);
  writeFileSync(file, '{}');
  bg.active().data.name = 'New school';
  bg.store.remember();
  sync();
  assert.ok(existsSync(link('School')));
  assert.ok(!existsSync(link('New school')));
  assert.equal(readFileSync(icon, 'utf8'), 'cached');
  writeFileSync(file, previous);
  bg.store.remember();
  sync();
  assert.equal(saved().sites[0].name, 'New school');
  assert.ok(!existsSync(link('School')));
  assert.ok(!existsSync(icon));
  assert.equal(shell.readShortcutLink(link('New school')).args, '--lms-id=' + data.partition);
});

async function launchShortcut(home) {
  app.emit('second-instance', {}, ['--lms-id=' + home.partition]);
  await setImmediate();
}

function coursePage(current) {
  return Object.assign(new EventEmitter(), {
    getURL: () => 'https://learn.example/courses',
    getTitle: () => 'Courses · School',
    isLoadingMainFrame: () => false,
    executeJavaScriptInIsolatedWorld: async () => current(),
  });
}

function switched(t) {
  const { file, start } = fixture(t);
  const home = newSite('https://learn.example/first');
  const homeId = newSite(address).partition;
  const other = newSite(address).partition;
  writeFileSync(file, JSON.stringify({ version: 1, sites: [{ ...home, homeId, id: other }] }));
  const bg = start();
  bg.launch();
  const site = bg.active();
  const state = { current: other, leave: false, questions: 0 };
  const page = coursePage(() => state.current);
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
      state.current = homeId;
    },
  };
  guardUnloads(new EventEmitter(), {
    showMessageBoxSync() {
      state.questions++;
      return Number(state.leave);
    },
  }).watch(site.window);
  const shortcut = () => launchShortcut(home);
  return { site, home, other, visits, shortcut, state };
}

test('a company shortcut returns a switched window home and respects Stay', async (t) => {
  const { site, home, visits, shortcut, state, other } = switched(t);
  const target = home.address;
  await shortcut();
  assert.deepEqual(visits, []);
  assert.equal(state.questions, 1);
  state.leave = true;
  await shortcut();
  await shortcut();
  assert.deepEqual(visits, [target]);
  assert.equal(state.questions, 2);
  delete site.data.homeId;
  Object.assign(site.data, { publicName: true, name: 'School' });
  state.current = other;
  await shortcut();
  assert.deepEqual(visits, [target, home.address]);
});
