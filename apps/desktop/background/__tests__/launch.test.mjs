import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { existsSync } from 'node:fs';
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

test('a new address on another origin is confirmed', async (t) => {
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
  assert.deepEqual(opened, [address, address + '/next']);
  assert.equal(ask.mock.callCount(), 1);
});
