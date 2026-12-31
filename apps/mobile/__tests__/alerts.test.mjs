import assert from 'node:assert/strict';
import test from 'node:test';
import { Buffer } from 'node:buffer';
import { installation, retirement } from '../src/installation.ts';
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
    deleteItemAsync: async (key) => values.delete(key),
  };
};

test('each server gets one random 32-byte key, and it survives a restart', async (t) => {
  const store = storage();
  const bytes = Buffer.from(Array.from({ length: 32 }, (_, i) => 255 - i));
  const random = t.mock.fn(async (size) => {
    assert.equal(size, 32);
    return bytes;
  });
  const first = installation(store, random);
  const expected = bytes.toString('base64url');
  assert.match(expected, /^[\w-]{43}$/);
  assert.deepEqual(await Promise.all([first.key(origin), first.key(origin)]), [expected, expected]);
  assert.equal(await installation(store, random).key(origin), expected);
  assert.equal(random.mock.callCount(), 1);
  await first.key('https://learn.example.org:8443');
  assert.equal(random.mock.callCount(), 2);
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

for (const signIn of [site.address, origin + '/sign-in', 'https://login.example.org/auth']) {
  test('the next person to sign in gets the alerts, by way of ' + signIn, async () => {
    const { show, calls } = web();
    await show();
    await show(admin);
    assert.deepEqual(calls, [get, put(token)]);
    // The session ran out, so nobody signed out.
    await show(signIn);
    assert.deepEqual(calls, [get, put(token)]);
    await show();
    await show(admin);
    assert.deepEqual(calls, [get, put(token), put(token)]);
  });
}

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
  assert.deepEqual(calls, [get, 'forget']);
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

test('a registration without an answer is sent again on the next page, and then no more', async () => {
  for (const status of [0, 500]) {
    const { calls, show } = web([200, status, 201]);
    await show();
    await show(learner + '/courses');
    await show(admin);
    assert.deepEqual(calls, [get, put(token), put(token)]);
  }
});

test('a phone that the server could not remove gives its token back', async () => {
  for (const [status, ends] of [
    [204, []],
    [404, []],
    [0, ['retire']],
    [401, ['retire']],
    [500, ['retire']],
  ]) {
    const { calls, show, service } = web([200, 201, status]);
    await show();
    await service.leave();
    assert.deepEqual(calls.slice(2), [remove, ...ends]);
  }
});

test('a token that has to go is remembered until Firebase took it back', async (t) => {
  const store = storage();
  let online = false;
  const unregister = t.mock.fn(async () => {
    if (!online) {
      throw new Error('offline');
    }
  });
  await assert.rejects(retirement(store, unregister).retire(), /offline/);
  // The app started again. A new token has to wait for the old one to go.
  const next = retirement(store, unregister);
  await assert.rejects(next.finish(), /offline/);
  online = true;
  await next.finish();
  await next.finish();
  assert.equal(unregister.mock.callCount(), 3);
});

test('signing out after a restart ends alerts even if the registration check failed', async () => {
  const { calls, show, service } = web([0]);
  await show();
  await service.leave();
  assert.deepEqual(calls, [get, 'forget']);
});

test('a token from before a restart is taken back once, an unused one never', async (t) => {
  const store = storage();
  const unregister = t.mock.fn(async () => {});
  await retirement(store, unregister).forget();
  assert.equal(unregister.mock.callCount(), 0);
  await retirement(store, unregister).use();
  const next = retirement(store, unregister);
  await next.forget();
  await next.forget();
  assert.equal(unregister.mock.callCount(), 1);
});

test('a token change during a lesson is sent from the lesson', async () => {
  const { calls, show, service } = web();
  await show();
  await show(origin + '/courses/safety/lessons/welcome');
  service.change(fresh);
  await tick();
  assert.deepEqual(calls, [get, put(token), put(fresh)]);
});

test('another account ends alerts from before a restart even when no page was ready', async () => {
  const { calls, service } = web();
  assert.equal(service.leave(), undefined);
  await tick();
  assert.deepEqual(calls, ['forget']);
});

test('a server that answers with a page of its own counts as one without alerts', async (t) => {
  const { calls, device, show } = web(['page']);
  device.permission = t.mock.fn();
  await show();
  await show(admin);
  assert.deepEqual(calls, [get]);
  assert.equal(device.permission.mock.callCount(), 0);
});
