import assert from 'node:assert/strict';
import test from 'node:test';
import { HostedAuth } from '../auth.mjs';

const origin = 'https://learn.example';
const provider = 'https://accounts.example/login';
const signIn = origin + '/auth/sign-in';

/** @param {() => void} [expired] */
function setup(t, expired = assert.fail) {
  const auth = new HostedAuth(origin, expired);
  t.after(() => auth.reset());
  return auth;
}

test('only a sign-in or sign-out request in this window starts a hosted redirect', (t) => {
  const auth = setup(t);
  const other = setup(t);
  for (const url of [
    '/sign-in',
    '/auth/sign-in/help',
    '/auth/callback',
    '/auth/sign-out',
    '/?next=/auth/sign-in',
  ]) {
    auth.request({ url: origin + url, method: 'GET' });
    assert.equal(auth.navigation(provider, true), 'browser');
  }
  auth.request({ url: signIn, method: 'GET', initiatorOrigin: 'https://other.example' });
  assert.equal(auth.navigation(provider, true), 'browser');
  auth.request({ url: signIn + '?provider=oidc', method: 'GET' });
  assert.equal(auth.navigation(provider, false), 'browser');
  assert.equal(auth.navigation(provider, true), 'inside');
  assert.equal(other.navigation(provider, true), 'browser');
  assert.equal(other.request({ url: provider }), false);
});

test('only a successful sign-in document can submit the hosted form', (t) => {
  const auth = setup(t);
  auth.committed(signIn, 200);
  assert.equal(auth.navigation(provider, false), 'browser');
  auth.request({ url: signIn, method: 'GET' });
  auth.committed(signIn, 200);
  assert.equal(auth.navigation(provider, false), 'browser');
  auth.request({ url: signIn, method: 'POST' });
  auth.committed(signIn, 403);
  assert.equal(auth.navigation(provider, false), 'browser');
  auth.request({ url: signIn, method: 'POST' });
  auth.committed(signIn, 200);
  assert.equal(auth.navigation(provider, false), 'inside');
  assert.ok(auth.request({ url: provider, method: 'POST' }));
  auth.committed(provider, 200);
  assert.equal(auth.navigation('https://id.example/verify', false), 'inside');
  auth.request({ url: origin + '/auth/callback', method: 'GET' });
  assert.equal(auth.navigation(provider, true), 'browser');
  assert.equal(auth.request({ url: provider }), false);
});

test('hosted sign-out accepts secure destinations and loopback HTTP', (t) => {
  const auth = setup(t);
  auth.request({ url: origin + '/auth/sign-out', method: 'POST' });
  for (const url of ['file:///home', 'http://accounts.example', 'https://user@accounts.example']) {
    assert.equal(auth.navigation(url, true), 'blocked');
  }
  assert.equal(auth.navigation('http://localhost:3000/logout', true), 'inside');
  auth.request({ url: origin + '/', method: 'GET' });
  assert.equal(auth.navigation(provider, true), 'browser');
});

test('the ten-minute limit covers the whole attempt', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let expired = 0;
  const auth = setup(t, () => expired++);
  auth.request({ url: signIn, method: 'GET' });
  assert.equal(auth.navigation(provider, true), 'inside');
  t.mock.timers.tick(9 * 60 * 1000);
  assert.ok(auth.request({ url: provider }));
  t.mock.timers.tick(60 * 1000);
  assert.equal(expired, 1);
  assert.equal(auth.request({ url: provider }), false);
  assert.equal(auth.navigation(provider, true), 'browser');
});

test('both LMS Google buttons and hosted Google sign-in offer another method', (t) => {
  const auth = setup(t);
  assert.equal(auth.navigation(origin + '/auth/google', false), 'google');
  assert.equal(auth.navigation(signIn + '?provider=google', false), 'google');
  auth.request({ url: signIn, method: 'GET' });
  assert.equal(auth.navigation('https://accounts.google.com/', true), 'google');
  auth.request({ url: signIn, method: 'GET' });
  assert.equal(auth.navigation('https://ACCOUNTS.GOOGLE.COM./', true), 'google');
  assert.equal(auth.navigation(provider, true), 'browser');
});
