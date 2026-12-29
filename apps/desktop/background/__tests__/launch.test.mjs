import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { existsSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { dirname } from 'node:path';
import { downloadName } from '../../../../packages/contracts/desktop.mjs';
import { initialHome } from '../../provision.mjs';
import { app, dialog } from './electron.mjs';
import { fixture } from './desktop-fixture.mjs';

const address = 'https://learn.example:8443/first';

test('a new address is confirmed once before opening', async (t) => {
  t.after(() => app.removeAllListeners('second-instance'));
  const { start, file } = fixture(t);
  const bg = start();
  const opened = [];
  bg.connect = (value) => opened.push(value);
  bg.select = () => opened.push('waiting');
  const answer = Promise.withResolvers();
  const ask = t.mock.method(dialog, 'showMessageBox', () => answer.promise);
  const args = ['yourlms://setup?site=' + encodeURIComponent(address)];
  bg.launch(address);
  app.emit('second-instance', {}, args);
  assert.deepEqual(opened, []);
  assert.equal(ask.mock.callCount(), 1);
  assert.equal(ask.mock.calls[0].arguments[0].detail, 'learn.example:8443\n\n' + address);
  answer.resolve({ response: 0 });
  await setImmediate();
  assert.deepEqual(opened, ['waiting']);
  assert.equal(existsSync(file), false);
  ask.mock.mockImplementation(async () => ({ response: 1 }));
  app.emit('second-instance', {}, args);
  await setImmediate();
  assert.deepEqual(opened, ['waiting', address]);
  assert.equal(ask.mock.callCount(), 2);
});

test('setup links ask before opening new companies', async (t) => {
  t.after(() => app.removeAllListeners('second-instance'));
  const ask = t.mock.method(dialog, 'showMessageBox', async () => ({ response: 0 }));
  const bg = fixture(t).start();
  const opened = [];
  bg.connect = (home) => opened.push(home);
  bg.launch(address, 'https://learn.example:8443/second');
  const setup = (home) =>
    app.emit('second-instance', {}, ['yourlms://setup?site=' + encodeURIComponent(home)]);
  setup(address + '/next');
  setup('https://learn.example/first');
  await setImmediate();
  assert.deepEqual(opened, [address]);
  assert.equal(ask.mock.callCount(), 2);
});

test('a queued link leaves the installer handoff for the next launch', async (t) => {
  const cwd = process.cwd();
  t.after(() => process.chdir(cwd));
  const { file, start } = fixture(t);
  process.chdir(dirname(file));
  t.after(() => app.removeAllListeners('second-instance'));
  const handoff = 'lms-install.txt';
  writeFileSync(handoff, downloadName('School', address, 'exe'), 'utf16le');
  const home = () => initialHome({ packaged: true, platform: 'win32', executable: 'app.exe' });
  const bg = start();
  const opened = [];
  bg.connect = (value) => opened.push(value);
  app.emit('second-instance', {}, ['yourlms://open?site=other']);
  bg.launch(await home(), address);
  await setImmediate();
  assert.equal(existsSync(handoff), true);
  assert.deepEqual(opened, []);
  const canceled = start();
  canceled.launch(await home());
  await setImmediate();
  assert.equal(existsSync(handoff), true);
  const next = start();
  next.connect = bg.connect;
  next.launch(await home(), address);
  await setImmediate();
  assert.deepEqual(opened, [address]);
  assert.equal(existsSync(handoff), false);
});
