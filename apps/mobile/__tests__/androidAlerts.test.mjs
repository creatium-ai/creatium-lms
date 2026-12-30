import assert from 'node:assert/strict';
import test from 'node:test';
import * as installation from '../src/installation.ts';
import * as alerts from '../src/alerts.ts';
import { mount, web, origin, site, tick, learner, token, fresh } from './alerts.mjs';
import { load } from './render.mjs';
import { mountPage } from './page.mjs';

const android = 'android';
const action = 'tap';
const response = (identifier) => ({
  actionIdentifier: action,
  notification: {
    request: { identifier, content: { data: { url: 'https://login.example.org' } } },
  },
});

function emitter(t, initial) {
  const remove = t.mock.fn();
  const events = {};

  const channel = t.mock.fn();
  const ask = t.mock.fn(async () => ({ granted: true }));
  let data = token;

  const notifications = {
    setNotificationChannelAsync: channel,
    AndroidImportance: { HIGH: 4 },
    DEFAULT_ACTION_IDENTIFIER: action,
    setNotificationHandler: (handler) => (events.handler = handler),
    addPushTokenListener: (fn) => {
      events.change = fn;
      return { remove };
    },
    addNotificationResponseReceivedListener: (fn) => {
      events.open = fn;
      return { remove };
    },
    getLastNotificationResponse: () => initial,
    clearLastNotificationResponse: t.mock.fn(),
    getPermissionsAsync: async () => ({ granted: false, canAskAgain: true }),
    requestPermissionsAsync: ask,
    getDevicePushTokenAsync: async () => {
      events.change({ type: android, data });
      return { type: android, data };
    },
    unregisterForNotificationsAsync: async () => {
      data = fresh;
    },
  };

  return { remove, events, channel, ask, notifications };
}

function native(t, initial) {
  const { remove, events, channel, ask, notifications } = emitter(t, initial);
  const values = new Map();
  let sequence = 0;
  const modules = {
    './alerts': alerts,
    './installation': installation,
    'expo-notifications': notifications,
    'expo-crypto': {
      randomUUID: () => String(++sequence),
      getRandomBytesAsync: async (n) => new Uint8Array(n),
    },
    'expo-secure-store': {
      getItemAsync: async (key) => values.get(key),
      setItemAsync: async (key, value) => values.set(key, value),
      deleteItemAsync: async (key) => values.delete(key),
    },
  };
  const phone = load('androidAlerts.ts', modules).start();
  return { phone, events, channel, ask, remove, notifications };
}

test('iOS and Android builds without Firebase skip the native module', async (t) => {
  for (const [os, flag] of [
    ['ios', true],
    [android, undefined],
    [android, false],
  ]) {
    const { render, start } = mount(t, os, flag);
    assert.equal(render().waiting, false);
    await tick();
    assert.equal(render().alerts, undefined);
    assert.equal(start.mock.callCount(), 0);
  }
});

test('a closed app consumes one tap after the company is ready and ignores the payload address', async (t) => {
  const first = response('first');
  const { phone, events, notifications } = native(t, first);
  const { show, opened } = web([404], phone);
  assert.deepEqual(opened, []);
  await show();
  assert.deepEqual(opened, [learner + '/notifications']);
  assert.equal(notifications.clearLastNotificationResponse.mock.callCount(), 1);
  events.open(first);
  await show();
  assert.equal(opened.length, 1);
  await phone.leave();
  const next = web([404], phone, origin + '/');
  await next.show();
  events.open(response('second'));
  assert.deepEqual(next.opened, [learner + '/notifications']);
  assert.equal(opened.length, 1);
});

test('a tap before sign-in waits on the company page and opens the inbox after it', async (t) => {
  const { phone, events } = native(t);
  const { show, opened } = web([404], phone);
  await show(site.address + '/learner');
  events.open(response('early'));
  await show(origin + '/sign-in');
  assert.deepEqual(opened, []);
  await show();
  assert.deepEqual(opened, [learner + '/notifications']);
  await show();
  assert.equal(opened.length, 1);
});

test('foreground delivery displays an alert without navigating, listeners stop on cleanup', async (t) => {
  const { phone, events, remove } = native(t);
  const { show, opened } = web([404], phone);
  await show();
  const result = await events.handler.handleNotification(response('message'));
  assert.ok(result.shouldShowBanner && result.shouldShowList && result.shouldPlaySound);
  assert.deepEqual(opened, []);
  phone.stop();
  assert.equal(remove.mock.callCount(), 2);
});

test('Android sets one channel, asks once, renews after conflict and follows token changes', async (t) => {
  const { phone, events, channel, ask } = native(t);
  const { show, calls } = web([200, 409, 201], phone);
  assert.equal(ask.mock.callCount(), 0);
  await show();
  await show();
  assert.equal(channel.mock.callCount(), 1);
  assert.equal(
    channel.mock.calls[0].arguments[0],
    'expo_notifications_fallback_notification_channel',
  );
  assert.equal(channel.mock.calls[0].arguments[1].name, 'Notifications');
  assert.equal(ask.mock.callCount(), 1);
  assert.deepEqual(
    calls.slice(1).map(([, body]) => body.token),
    [token, fresh],
  );
  events.change({ type: android, data: token });
  await tick();
  assert.equal(calls.length, 4);
  assert.equal(calls.at(-1)[1].token, token);
});

test('switching waits for DELETE through the old page before mounting another company', async (t) => {
  const { service, calls, show } = web();
  const { render } = mount(t, android, true, service);
  assert.equal(render().waiting, true);
  await tick();
  assert.equal(render().alerts, service);
  await show();
  assert.equal(render(site).waiting, true);
  assert.deepEqual(calls.at(-1), ['DELETE', { token }]);
  await tick();
  assert.equal(render(site).waiting, false);
});

test('a loaded admin page waits for the company check and for the cover to close', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const show = t.mock.fn();
  const pause = t.mock.fn();
  const props = {
    alerts: { page: () => ({ show, pause }) },
    recheck: () => {
      props.recheck = undefined;
    },
  };
  const render = mountPage(site, props);
  const page = render();
  let script;
  page.view.current = { injectJavaScript: (code) => (script = code) };
  const url = origin + '/admin';
  page.loaded({ url });
  props.under = false;
  assert.equal(render().loading, true);
  assert.equal(show.mock.callCount(), 0);
  props.under = true;
  assert.ok(render().answer(script.match(/lms-check:\/\/account\/\d+\//)[0] + '%2Fharbor'));
  assert.equal(render().loading, false);
  assert.equal(show.mock.callCount(), 0);
  props.under = false;
  render();
  assert.equal(show.mock.calls[0].arguments[0], url);
  props.under = true;
  render();
  assert.equal(pause.mock.callCount(), 1);
  const check = t.mock.fn();
  props.onSignIn = check;
  render().checkReturn(origin + '/account/lms/open?address=bay');
  // Another company of the same LMS opens as it does without alerts. The saved one stays.
  assert.equal(check.mock.callCount(), 0);
});

test('without internet the phone keeps trying to give its token back', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { phone, notifications } = native(t);
  const { show } = web([200, 201, 0], phone);
  let online = false;
  notifications.unregisterForNotificationsAsync = t.mock.fn(async () => {
    if (!online) {
      throw new Error('offline');
    }
  });
  const tries = () => notifications.unregisterForNotificationsAsync.mock.callCount();
  await show();
  await tick();
  await phone.leave();
  await tick();
  assert.equal(tries(), 1);
  t.mock.timers.tick(30_000);
  await tick();
  assert.equal(tries(), 2);
  online = true;
  t.mock.timers.tick(30_000);
  await tick();
  assert.equal(tries(), 3);
  t.mock.timers.tick(90_000);
  await tick();
  assert.equal(tries(), 3);
});
