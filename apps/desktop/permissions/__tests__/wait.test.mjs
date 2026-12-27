import assert from 'node:assert/strict';
import test from 'node:test';
import { closeApp, within } from './wait.mjs';

test('a pending device request fails with the name of the wait', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const capture = within('audio capture', new Promise(() => {}));
  t.mock.timers.tick(10000);
  await assert.rejects(capture, /Timed out waiting for audio capture/);
});

test('a stalled shutdown stops the Electron process started by the test', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const child = { exitCode: null, signalCode: null };
  const app = { process: () => child, close: () => new Promise(() => {}) };
  const stopped = [];
  const closing = closeApp(app, (process) => stopped.push(process));
  t.mock.timers.tick(5000);
  await assert.rejects(closing, /Electron to close/);
  assert.deepEqual(stopped, [child]);
});

test('normal shutdown needs no forced stop', async () => {
  await closeApp({ process: () => ({}), close: async () => {} }, assert.fail);
});
