// The end of a sign-up and a page that is left abort requests. Any other abort has to fail its test.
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
const step = (options) => request('/sign-up', options);
const signIn = () => request('/auth/sign-in', { navigation: true });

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

test('the last step may be aborted before or after the sign-in is answered', () => {
  const [last, next] = [step(), signIn()];
  const answers = [
    ['response', last],
    ['response', next],
  ];
  assert.deepEqual(problemsAfter(...answers, ['requestfailed', last]), []);
  assert.deepEqual(problemsAfter(answers[0], ['requestfailed', last], answers[1]), []);
});

test('a step that no sign-in follows stays a problem', () => {
  const only = step();
  assert.deepEqual(problemsAfter(['response', only], ['requestfailed', only]), left('/sign-up'));
});

test('a sign-in that is refused does not explain it', () => {
  const only = step();
  const problems = problemsAfter(
    ['response', only],
    ['requestfailed', only],
    ['response', signIn(), 500],
  );
  assert.equal(problems.length, 2);
  assert.deepEqual(problems.slice(0, 1), left('/sign-up'));
});

test('an earlier step that was aborted stays a problem, also when the last one is not', () => {
  const [first, last] = [step(), step()];
  const problems = problemsAfter(
    ['response', first],
    ['requestfailed', first],
    ['response', last],
    ['requestfailed', last],
    ['response', signIn()],
  );
  assert.deepEqual(problems, left('/sign-up'));
  assert.deepEqual(
    problemsAfter(
      ['response', first],
      ['requestfailed', first],
      ['response', last],
      ['response', signIn()],
    ),
    left('/sign-up'),
  );
});

test('a step without an answer, or one that broke in another way, stays a problem', () => {
  const [silent, broken] = [step(), step({ errorText: 'net::ERR_FAILED' })];
  assert.deepEqual(
    problemsAfter(['requestfailed', silent], ['response', signIn()]),
    left('/sign-up'),
  );
  const problems = problemsAfter(
    ['response', broken],
    ['requestfailed', broken],
    ['response', signIn()],
  );
  assert.deepEqual(problems, [`request failed: ${HOST}/sign-up (net::ERR_FAILED)`]);
});

test('the page that answers a sign-in may be aborted, a form on another address may not', () => {
  const [page, other] = [signIn(), request('/start')];
  assert.deepEqual(problemsAfter(['response', page], ['requestfailed', page]), []);
  assert.deepEqual(
    problemsAfter(['response', other], ['requestfailed', other], ['response', signIn()]),
    left('/start'),
  );
});

test('a new logo that is still loading may be dropped, and a broken one is told', () => {
  const picture = (path, errorText) => ({ ...request(path, { errorText }), method: () => 'GET' });
  const logo = picture('/learner-api/me/logo?v=2&lms=one');
  assert.deepEqual(problemsAfter(['requestfailed', logo]), []);
  assert.equal(problemsAfter(['response', logo, 404]).length, 1);
  const lost = picture('/learner-api/me/logo?v=2', 'net::ERR_FAILED');
  assert.equal(problemsAfter(['requestfailed', lost]).length, 1);
  const other = '/learner-api/me/background?v=2';
  assert.deepEqual(problemsAfter(['requestfailed', picture(other)]), left(other));
});

test('a font of the PDF viewer may be dropped, and one that is broken is told', () => {
  const font = (url, errorText) => ({ ...request('', { errorText }), url: () => url });
  const own = 'chrome://resources/fonts/roboto.woff2';
  assert.deepEqual(problemsAfter(['requestfailed', font(own)]), []);
  assert.equal(problemsAfter(['requestfailed', font(own, 'net::ERR_FAILED')]).length, 1);
  const ours = `${HOST}/fonts/chrome://roboto.woff2`;
  assert.equal(problemsAfter(['requestfailed', font(ours)]).length, 1);
});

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
