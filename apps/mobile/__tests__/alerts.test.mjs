import assert from 'node:assert/strict';
import test from 'node:test';
import { Buffer } from 'node:buffer';
import { installation } from '../src/installation.ts';
import { web, token, fresh, learner, origin, site, tick } from './alerts.mjs';

const get = ['GET', undefined];
const remove = ['DELETE', { token }];
const put = (value) => [
  'PUT',
  {
    platform: 'android',
    key: 'test-key',
    token: value,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  },
];
const admin = origin + '/admin';
const logout = origin + '/auth/sign-out';
const storage = () => {
  const values = new Map();
  return {
    getItemAsync: async (key) => values.get(key),
    setItemAsync: async (key, value) => values.set(key, value),
  };
};

test('one random 32-byte key survives a new account, company and restart', async (t) => {
  const store = storage();
  const bytes = Buffer.from(Array.from({ length: 32 }, (_, i) => 255 - i));
  const random = t.mock.fn(async (size) => {
    assert.equal(size, 32);
    return bytes;
  });
  const first = installation(store, random);
  const expected = bytes.toString('base64url');
  assert.match(expected, /^[\w-]{43}$/);
  assert.deepEqual(await Promise.all([first.key(), first.key()]), [expected, expected]);
  assert.equal(await installation(store, random).key(), expected);
  assert.equal(random.mock.callCount(), 1);
});

test('a refusal survives restart even if Android would allow another question', async (t) => {
  const store = storage();
  const ask = t.mock.fn(async () => ({ granted: false }));
  const phone = {
    getPermissionsAsync: async () => ({ granted: false, canAskAgain: true }),
    requestPermissionsAsync: ask,
  };
  for (let i = 0; i < 2; i++) {
    const install = installation(store, assert.fail);
    const { device, show, calls } = web();
    device.permission = (current) => install.permission(phone, current);
    await show();
    assert.deepEqual(calls, [get]);
  }
  assert.equal(ask.mock.callCount(), 1);
});

test('only a current page can ask and concurrent checks share the system question', async (t) => {
  const install = installation(storage(), assert.fail);
  const ask = t.mock.fn(async () => ({ granted: true }));
  const phone = {
    getPermissionsAsync: async () => ({ granted: false, canAskAgain: true }),
    requestPermissionsAsync: ask,
  };
  assert.equal(await install.permission(phone, () => false), false);
  assert.equal(ask.mock.callCount(), 0);
  const check = () => install.permission(phone, () => true);
  assert.deepEqual(await Promise.all([check(), check()]), [true, true]);
  assert.equal(ask.mock.callCount(), 1);
});

test('a disabled company never asks or gets a token', async (t) => {
  const { show, device, calls } = web([404]);
  device.permission = t.mock.fn();
  device.token = t.mock.fn();
  await show();
  await show(admin);
  assert.deepEqual(calls, [get]);
  assert.equal(device.permission.mock.callCount(), 0);
  assert.equal(device.token.mock.callCount(), 0);
});

test('after a "no", other pages do not check again until the app starts again', async (t) => {
  const { device, show, calls } = web();
  device.permission = t.mock.fn(async () => false);
  await show();
  await show(learner + '/courses');
  assert.deepEqual(calls, [['GET', undefined]]);
  assert.equal(device.permission.mock.callCount(), 1);
});

test('sign-in and other origins wait for a signed-in page, and reloads skip registration', async () => {
  const { show, calls } = web([204]);
  for (const url of [
    site.address,
    site.address + '/learner',
    origin + '/sign-in',
    'https://login.example.org/admin',
  ]) {
    await show(url);
  }
  assert.deepEqual(calls, []);
  await show(admin);
  await show();
  assert.deepEqual(calls, [get, put(token)]);
  const restart = web();
  await restart.show();
  assert.deepEqual(restart.calls, calls);
});

test('a 409 replaces the token and retries once, even on a second conflict', async () => {
  const { calls, show } = web([200, 409, 409]);
  await show();
  assert.deepEqual(calls, [get, put(token), put(fresh)]);
});

test('a token change updates only the active view and ignores native token echoes', async () => {
  const { calls, show, service } = web();
  service.change(fresh);
  await show();
  service.change(token);
  service.change(fresh);
  await tick();
  service.change(fresh);
  await tick();
  assert.deepEqual(calls, [get, put(token), put(fresh)]);
  await service.leave();
  assert.deepEqual(calls.at(-1), ['DELETE', { token: fresh }]);
});

test('a top-level sign-out waits for removal, then posts once', async () => {
  const { calls, show, view } = web();
  await show();
  assert.equal(view.intercept(logout, 'https://login.example.org/'), false);
  assert.equal(view.intercept(logout, learner), true);
  assert.deepEqual(calls.at(-1), remove);
  await tick();
  assert.equal(calls.at(-1), 'submit');
  assert.equal(view.intercept(logout, learner), false);
  await show(admin);
  assert.deepEqual(calls.slice(-2), [get, put(token)]);
});

test('a company link in the page removes the old registration before changing the session', async () => {
  const { calls, show, view, opened } = web();
  const link = origin + '/account/lms/open?address=bay';
  await show();
  assert.ok(view.intercept(link));
  assert.deepEqual(calls.at(-1), remove);
  assert.deepEqual(opened, []);
  await tick();
  assert.deepEqual(opened, [link]);
  assert.equal(view.intercept(link), false);
});

test('a missing reply can delay leaving for at most one second', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { calls, show, service } = web([200, 201, new Promise(() => {})]);
  await show();
  const leaving = service.leave();
  assert.deepEqual(calls.at(-1), remove);
  t.mock.timers.tick(1000);
  await leaving;
});

test('switching while permission is pending cannot send credentials to either view', async () => {
  const { calls, device, service, show } = web();
  let allow;
  device.permission = () => new Promise((resolve) => (allow = resolve));
  await show();
  await service.leave();
  allow(true);
  await tick();
  assert.deepEqual(calls, [get]);
});

test('navigation cancels a pending check before a late success can ask', async (t) => {
  let respond;
  const pending = new Promise((resolve) => (respond = resolve));
  const { calls, device, view, show } = web([pending]);
  device.permission = t.mock.fn();
  await show();
  view.pause();
  respond(200);
  await tick();
  assert.equal(device.permission.mock.callCount(), 0);
  assert.deepEqual(calls, [get]);
});
