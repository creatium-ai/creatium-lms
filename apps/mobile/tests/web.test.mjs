import test from 'node:test';
import assert from 'node:assert/strict';
import { back, destination, failure, navigation, retryUrl } from '../src/navigation.ts';

const origin = 'https://learn.example';
const home = origin + '/harbor';
const host = 'https://login.example';
const start = host + '/realms/lms/protocol/openid-connect/';
const auth =
  start + 'auth?client_id=lms-web&redirect_uri=' + encodeURIComponent(origin + '/auth/callback');
const lesson = origin + '/courses/10?lesson=2#part';

test('full origin controls navigation, including popups and port changes', () => {
  for (const value of [home, lesson, origin + ':443/sign-in', origin + '/auth/callback?code=123']) {
    assert.equal(destination(origin, value), 'inside');
  }
  for (const value of [origin + '.example', origin + ':444', 'http://learn.example', auth]) {
    assert.equal(destination(origin, value), 'browser');
  }
  for (const value of [
    'javascript:1',
    'file:///test',
    'data:text/plain,test',
    'yourlms://setup',
    'https://a:b@learn.example',
    'blob:test',
    'about:blank',
    'https:///fake',
    'tel:123',
  ]) {
    assert.equal(destination(origin, value), 'blocked');
  }
});

test('lesson frames can load without opening a browser or starting hosted sign-in', () => {
  const guard = navigation(home);
  assert.equal(guard.visit(host, false), 'inside');
  assert.equal(guard.visit('about:blank', false), 'inside');
  assert.equal(guard.visit('http://learn.example', false), 'blocked');
  assert.equal(guard.visit('file:///tmp', false), 'blocked');
  guard.visit(origin + '/auth/sign-in', false);
  assert.equal(guard.visit(auth), 'browser');
});

test('only an LMS sign-in can hand off to its matching hosted provider, until return', () => {
  const guard = navigation(home);
  assert.equal(guard.visit(auth), 'browser');
  guard.visit(origin + '/auth/sign-in?returnTo=/courses');
  assert.equal(guard.visit(host + '/other'), 'browser');
  assert.equal(guard.visit(auth.replace('learn.example', 'other.example')), 'browser');
  assert.equal(guard.visit(auth.replace('lms-web', 'other')), 'browser');
  assert.equal(guard.visit(auth), 'inside');
  assert.equal(guard.visit(host + '/login-actions/authenticate'), 'inside');
  assert.equal(guard.visit('https://other.example/'), 'browser');
  assert.equal(guard.visit(origin + '/auth/callback'), 'inside');
  assert.equal(guard.visit(host), 'browser');
});

test('hosted sign-out and sign-in time out after ten minutes', () => {
  const guard = navigation(home);
  const logout =
    start + 'logout?client_id=lms-web&post_logout_redirect_uri=' + encodeURIComponent(home);
  for (const [path, target] of [
    ['sign-in', auth],
    ['sign-out', logout],
  ]) {
    guard.visit(origin + '/auth/' + path, true, 1);
    assert.equal(guard.visit(target, true, 2), 'inside');
    assert.equal(guard.visit(host, true, 600001), 'browser');
  }
});

test('Android passes back to the system only after the page history is empty', () => {
  let count = 0;
  assert.equal(
    back(true, () => count++),
    true,
  );
  assert.equal(count, 1);
  assert.equal(back(false, assert.fail), false);
});

test('retry keeps the full failed page and cannot promote an outside URL', () => {
  const guard = navigation(home);
  assert.equal(retryUrl(lesson, home, guard, home), lesson);
  assert.equal(retryUrl('', lesson, guard, home), lesson);
  assert.equal(retryUrl(host, 'file:///bad', guard, home), home);
  assert.equal(failure(true), 'You’re offline');
  assert.equal(failure(false, -1009), 'You’re offline');
  assert.equal(failure(false, -2), 'This page could not be opened');
  assert.equal(failure(false), 'This page could not be opened');
});
