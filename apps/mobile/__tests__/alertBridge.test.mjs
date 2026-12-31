import assert from 'node:assert/strict';
import test from 'node:test';
import { URL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { alertBridge } from '../src/alertBridge.ts';
import { android } from './android.mjs';

const origin = 'https://learn.example.org';
const url = origin + '/learner';
const page = new URL(url);
const other = origin + ':444';
const id = 'test-request';
const get = { method: 'GET' };
const success = { id, status: 204 };
const message = (value) => ({ url: origin, isTopFrame: true, data: JSON.stringify(value) });

test('Android drops messages without a verified top frame and source origin', () => {
  const view = android()['RNCWebView.java'];
  assert.match(
    view,
    /if \(!isMainFrame \|\| !sourceOrigin.toString\(\).equals\(lmsOrigin\)\) return;/,
  );
  assert.doesNotMatch(view, /addJavascriptInterface\(fallbackBridge/);
});

test('only the expected reply from the top company page completes a request', async () => {
  const bridge = alertBridge(
    origin,
    () => {},
    () => id,
  );
  const result = bridge.request(page, get);
  const valid = message(success);
  for (const fake of [
    { ...valid, url: other },
    { ...valid, isTopFrame: false },
    { ...valid, isTopFrame: undefined },
    { ...valid, data: '{' },
    message({ ...success, id: 'old' }),
    message({ ...success, url }),
    message({ id, status: '200' }),
    message({ id, status: 200.1 }),
    message({ id, status: 600 }),
  ]) {
    bridge.answer(fake);
  }
  bridge.answer(message({ id, status: 404 }));
  assert.equal(await result, 404);
});

test('a late answer cannot finish the next request or revive a timeout', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let n = 0;
  const bridge = alertBridge(
    origin,
    () => {},
    () => String(++n),
  );
  const first = bridge.request(page, get);
  t.mock.timers.tick(10000);
  assert.equal(await first, 0);
  const second = bridge.request(page, get);
  bridge.answer(message({ id: '1', status: 200 }));
  bridge.answer(message({ id: '2', status: 409 }));
  assert.equal(await second, 409);
});

const form = 'form[action="/auth/sign-in"]';

function run(script, target, main, { frame = false, signIn = false } = {}) {
  const calls = [];
  const responses = [];
  const window = {
    ReactNativeWebView: { postMessage: (data) => responses.push(JSON.parse(data)) },
  };
  window.top = frame ? {} : window;
  const document = {
    querySelector: (selector) => selector === main || (signIn && selector.includes(form)),
  };
  const fetch = async (path, options) => {
    calls.push({ path, ...options });
    return { ok: true, status: 204, headers: new Map([['content-type', 'application/json']]) };
  };
  runInNewContext(script, { location: new URL(target), document, fetch, window });
  return { calls, responses };
}

test('the page sends only a status, uses the session and refuses redirects', async () => {
  let script;
  const bridge = alertBridge(
    origin,
    (code) => (script = code),
    () => id,
  );
  const pending = bridge.request(page, get);
  const main = 'main#learner-main';
  const { calls, responses } = run(script, url, main);
  await new Promise((resolve) => globalThis.queueMicrotask(resolve));
  assert.deepEqual(responses, [success]);
  const [call] = calls;
  assert.equal(call.path, '/learner-api/me/devices');
  assert.equal(call.method, 'GET');
  assert.equal(call.credentials, 'same-origin');
  assert.equal(call.mode, call.credentials);
  assert.equal(call.redirect, 'error');
  assert.equal(call.cache, 'no-store');
  bridge.answer(message(responses[0]));
  assert.equal(await pending, success.status);
});

test('no device data reaches another origin, frame, sign-in form or replaced page', () => {
  const main = 'main#admin-main';
  const admin = origin + '/admin';
  const body = { token: 'test-phone', key: 'test-key', platform: 'android', timeZone: 'UTC' };
  let script;
  const bridge = alertBridge(
    origin,
    (code) => (script = code),
    () => id,
  );
  void bridge.request(new URL(admin), { method: 'PUT', body });
  for (const args of [
    [other + '/admin', main],
    [admin, main, { frame: true }],
    [admin, main, { signIn: true }],
    [admin],
    [url, main],
  ]) {
    assert.deepEqual(run(script, ...args).calls, []);
  }
  const [call] = run(script, admin, main).calls;
  assert.equal(call.method, 'PUT');
  assert.equal(call.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(call.body), body);
  bridge.cancel();
});
