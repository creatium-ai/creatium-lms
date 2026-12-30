import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { URL } from 'node:url';
import { tabNavigation, windowToken } from '../src/tabNavigation.ts';

const origin = 'https://learn.example';
const courses = origin + '/courses';
const practice = courses + '/42';
const tool = 'https://tool.example/start';
const inside = 'inside';

test('only pending native windows can become tab sources', () => {
  const key = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  assert.equal(windowToken('lms-window:' + key), true);
  assert.equal(windowToken('lms-window:post:' + key), true);
  assert.equal(windowToken(tool), false);
  assert.equal(windowToken('javascript:alert(1)'), false);
});

test('My courses opens over the unsaved practice and has its own Back', () => {
  const learner = readFileSync(new URL('../src/Learner.tsx', import.meta.url), 'utf8');
  const tab = readFileSync(new URL('../src/Tab.tsx', import.meta.url), 'utf8');
  assert.match(learner, /onOpenWindow:.*openTab\(targetUrl\)/);
  assert.doesNotMatch(learner, /setSource/);
  assert.match(learner, /<LmsPage[^]*?tabs.map[^]*?<Tab/);
  assert.match(tab, /useHistory\(/);
  assert.match(tab, /onPress=\{tab.goBack\}/);
  assert.match(tab, /<WebView<object>[^]*?uri: props.token/);
  const child = tabNavigation(practice);
  assert.equal(child.route(courses, true), inside);
  assert.equal(child.signedIn(courses), false);
  assert.equal(child.route(tool, true), 'browser');
});

test('a sign-in window closes when the learner returns to courses', () => {
  const child = tabNavigation(practice);
  assert.equal(child.route(origin + '/auth/sign-in', true), inside);
  assert.equal(child.signedIn(tool), false);
  assert.equal(child.signedIn(courses), true);
});

test('a sign-in tab waits for its return page on a shared host', () => {
  const child = tabNavigation(practice);
  const login = origin + '/realms/lms/protocol/openid-connect/auth';
  assert.equal(child.route(origin + '/auth/sign-in?returnTo=%2Fcourses', true), inside);
  for (const page of [
    login,
    origin + '/realms/lms/login-actions/authenticate',
    origin + '/learner',
  ]) {
    assert.equal(child.route(page, true), inside);
    assert.equal(child.signedIn(page), false);
  }
  assert.equal(child.signedIn('https://other.example/courses'), false);
  assert.equal(child.signedIn(courses), true);
});

test('a company sign-in tab closes only at the requested learner page', () => {
  const child = tabNavigation(practice);
  assert.equal(child.route(origin + '/harbor?returnTo=%2Flearner', true), inside);
  assert.equal(child.signedIn(courses), false);
  assert.equal(child.signedIn(origin + '/learner'), true);
});

test('an empty link POST and an LTI POST can follow HTTPS redirects in their own window', () => {
  const link = origin + '/learner-api/me/courses/42/open?lms=1';
  for (const action of [link, tool]) {
    const child = tabNavigation(practice);
    assert.equal(child.route(action, true, practice), inside);
    assert.equal(child.started(action), inside);
    assert.equal(child.route(tool, true), inside);
    assert.equal(child.signedIn(courses), false);
    assert.equal(child.route('http://tool.example', true), 'blocked');
    assert.equal(child.route('file:///lesson', true), 'blocked');
  }
});

test('WebKit preserves a POST when the child does not report a source frame', () => {
  const child = tabNavigation(practice, 'lms-window:post:1');
  assert.equal(child.route(tool, true, ''), inside);
});

test('frames cannot turn an ordinary popup into a form launch', () => {
  const child = tabNavigation(practice);
  assert.equal(child.route(tool, false, practice), inside);
  assert.equal(child.route(tool, true), 'browser');
});
