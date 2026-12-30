import test from 'node:test';
import assert from 'node:assert/strict';
import {
  back,
  destination,
  failure,
  navigation,
  nextSource,
  retryUrl,
  signInTab,
} from '../src/navigation.ts';

const origin = 'https://learn.example';
const home = origin + '/harbor';
const signIn = origin + '/auth/sign-in';
const host = 'https://login.example';
const start = host + '/realms/lms/protocol/openid-connect/';
const auth =
  start + 'auth?client_id=lms-web&redirect_uri=' + encodeURIComponent(origin + '/auth/callback');
const form = start + 'auth?lms_company=team-1';
const lesson = origin + '/courses/10?lesson=2#part';

test('retry never replays a hosted form, even while its server is trusted', () => {
  const guard = navigation(home);
  guard.visit(signIn);
  assert.equal(guard.visit(form, true, Date.now(), signIn), 'inside');
  const step = host + '/login-actions/authenticate?execution=password';
  assert.equal(guard.trusted(step), true);
  assert.equal(retryUrl(step, lesson, guard, home), home);
  assert.equal(retryUrl('', step, guard, home), home);
  assert.equal(retryUrl(origin + ':444/page', lesson, guard, home), home);
});

test('trying again after an account form returns home', () => {
  const guard = navigation(home);
  for (const page of [origin + '/auth/sign-out', signIn, origin + '/auth/google?next=1']) {
    assert.equal(retryUrl(page, lesson, guard, home), home);
    assert.equal(retryUrl('', page, guard, home), home);
  }
});

test('each press on the same file gives the web view a new request', () => {
  const file = origin + '/media/notes.pdf?v=2#page=1';
  let source = { uri: lesson };
  for (let press = 0; press < 3; press++) {
    const next = nextSource(source, file);
    assert.notDeepEqual(next, source);
    assert.equal(next.uri, file);
    assert.equal(next.method ?? 'GET', 'GET');
    source = next;
  }
});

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
  guard.visit(signIn, false);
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

test('the LMS posts hidden sign-in fields and only the company stays in the action', () => {
  for (const server of [host, origin, host + ':9443', origin + ':8443']) {
    for (const query of ['', '?lms_company=team-1']) {
      const guard = navigation(home);
      const action = server + '/realms/lms/protocol/openid-connect/auth' + query;
      guard.visit(signIn, true, 0);
      assert.equal(guard.visit(action, true, 1, signIn), 'inside');
      assert.equal(guard.visit(action, true, 2), 'inside');
      for (const step of ['code', 'password']) {
        const url = server + '/login-actions/authenticate?execution=' + step;
        assert.equal(guard.visit(url, true, 600001, action), 'inside');
        assert.equal(guard.trusted(url), true);
      }
      assert.equal(guard.visit('https://other.example/'), 'browser');
      assert.equal(guard.visit(origin + '/auth/callback?code=123'), 'inside');
      assert.equal(guard.trusted(server), server === origin);
    }
  }
});

test('a bare form needs the top LMS sign-in form, never a frame or a link', () => {
  const guard = navigation(home);
  guard.visit(signIn);
  assert.equal(guard.visit(form), 'browser');
  assert.equal(guard.visit(form, false, 1, signIn), 'inside');
  for (const page of [host + '/auth/sign-in', origin + ':444/auth/sign-in']) {
    assert.equal(guard.visit(form, true, 1, page), 'browser');
  }
  for (const url of [host, form + '&next=bad', form.replace('https:', 'http:')]) {
    assert.equal(guard.visit(url, true, 1, signIn), 'browser');
  }
  assert.equal(guard.trusted(host), false);
});

test('Android may still name the page before the sign-in, but another page ends it', () => {
  const guard = navigation(home);
  guard.visit(signIn);
  guard.visit(lesson);
  assert.equal(guard.visit(form, true, 1, lesson), 'browser');
  guard.visit(signIn);
  assert.equal(guard.visit(form, true, 1, home), 'inside');
});

test('a late notice of a page neither ends a sign-in nor opens the browser', () => {
  const guard = navigation(home);
  guard.visit(signIn, true, 0);
  assert.equal(guard.started(home, 1), 'inside');
  assert.equal(guard.visit(form, true, 2, signIn), 'inside');
  assert.equal(guard.started(signIn, 3), 'inside');
  assert.equal(guard.started(form, 4), 'inside');
  guard.visit(origin + '/auth/callback?code=1', true, 5);
  assert.equal(guard.started(form, 6), 'inside');
  assert.equal(guard.started(form, 6000), 'browser');
  assert.equal(guard.visit(form, true, 7, signIn), 'browser');
});

test('a sign-in opened as the first page can still go on to its server', () => {
  const guard = navigation(home);
  guard.started(signIn, 0);
  assert.equal(guard.visit(auth, true, 1), 'inside');
});

test('a redirect must return to the exact LMS origin including its port', () => {
  const guard = navigation(origin + ':8443/team-1');
  guard.visit(origin + ':8443/auth/sign-in');
  assert.equal(guard.visit(auth), 'browser');
  assert.equal(guard.visit(auth.replace('learn.example', 'learn.example%3A8443')), 'inside');
});

test('hosted sign-out and unused sign-in attempts time out after ten minutes', () => {
  const guard = navigation(home);
  const logout =
    start + 'logout?client_id=lms-web&post_logout_redirect_uri=' + encodeURIComponent(home);
  for (const [path, target] of [
    ['sign-in', auth],
    ['sign-out', logout],
  ]) {
    guard.visit(origin + '/auth/' + path, true, 1);
    assert.equal(guard.visit(target, true, 600001), 'browser');
    guard.visit(origin + '/auth/' + path, true, 1);
    assert.equal(guard.visit(target, true, 2), 'inside');
    assert.equal(guard.visit(host, true, 600001), path === 'sign-in' ? 'inside' : 'browser');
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

test('a sign-in asked for in a new tab keeps the page with the unsaved result', () => {
  for (const path of ['/auth/sign-in?from=/learner', '/sign-in', '/harbor?from=/learner']) {
    assert.equal(signInTab('https://learn.example' + path), true);
  }
  for (const path of ['/learner', '/learner-api/files/1', '/learner/courses/1']) {
    assert.equal(signInTab('https://learn.example' + path), false);
  }
});
