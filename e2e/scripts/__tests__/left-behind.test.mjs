// A page that is left drops what it still asked for. A request that stops for another reason has to
// fail its test.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { collectPageProblems } from '../../fixtures/page-problems.ts';

const HOST = 'http://localhost:3000';
const MAIN = {};

const request = (
  path,
  { navigation = false, errorText = 'net::ERR_ABORTED', method = 'POST', headers = {} } = {},
) => ({
  url: () => `${HOST}${path}`,
  method: () => method,
  headers: () => headers,
  frame: () => MAIN,
  resourceType: () => (navigation ? 'document' : 'fetch'),
  isNavigationRequest: () => navigation,
  failure: () => ({ errorText }),
});

/** A stand-in for the page: what happens on it, in the order given. */
function problemsAfter(...events) {
  const page = Object.assign(new EventEmitter(), { mainFrame: () => MAIN });
  const problems = collectPageProblems(page);
  for (const [name, asked, status = 200] of events) {
    const response = { status: () => status, url: asked.url, request: () => asked };
    page.emit(name, name === 'response' ? response : asked);
  }
  return problems;
}
const left = (path) => [`request failed: ${HOST}${path} (net::ERR_ABORTED)`];

const BRAND = '/admin/brand';
const refresh = (options) =>
  request(`${BRAND}?_rsc=1`, { method: 'GET', headers: { rsc: '1' }, ...options });
const save = (options) => request(BRAND, { headers: { 'next-action': 'a1' }, ...options });
const load = () => request('/courses', { method: 'GET', navigation: true });

test('what the page still asked for may be aborted once the test loads another page', () => {
  const [again, saved] = [refresh(), save()];
  const events = [
    ['request', saved],
    ['response', saved],
    ['request', again],
    ['request', load()],
    ['requestfailed', saved],
    ['requestfailed', again],
  ];
  assert.deepEqual(problemsAfter(...events), []);
});

test('a refresh or a save that stops while the page stays is a problem', () => {
  for (const asked of [refresh(), save()]) {
    const told = [`request failed: ${asked.url()} (net::ERR_ABORTED)`];
    const [start, answer, stop] = ['request', 'response', 'requestfailed'].map((n) => [n, asked]);
    assert.deepEqual(problemsAfter(start, answer, stop), told);
    assert.deepEqual(problemsAfter(['request', load()], start, answer, stop), told);
    assert.deepEqual(problemsAfter(start, answer, stop, ['request', load()]), told);
  }
});

test('a page load in a frame leaves nothing behind', () => {
  const again = refresh();
  const inside = { ...load(), frame: () => ({}) };
  const events = [
    ['request', again],
    ['request', inside],
    ['requestfailed', again],
  ];
  assert.deepEqual(problemsAfter(...events), left(`${BRAND}?_rsc=1`));
});

test('a save without an answer is a problem, also when the test leaves the page', () => {
  const lost = save();
  const events = [
    ['request', lost],
    ['request', load()],
    ['requestfailed', lost],
  ];
  assert.deepEqual(problemsAfter(...events), left(BRAND));
});

test('leaving the page explains no refusal, no broken request and no other request', () => {
  const after = (asked, ...answer) =>
    problemsAfter(['request', asked], ...answer, ['request', load()], ['requestfailed', asked]);
  const refused = save();
  assert.equal(after(refused, ['response', refused, 500]).length, 2);
  assert.equal(after(refresh({ errorText: 'net::ERR_FAILED' })).length, 1);
  const other = request('/learner-api/me', { method: 'GET' });
  assert.deepEqual(after(other, ['response', other]), left('/learner-api/me'));
});
