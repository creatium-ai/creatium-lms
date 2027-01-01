// The end of a sign-up aborts a request that was answered. Any other abort has to fail its test.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { collectPageProblems } from '../../fixtures/page-problems.ts';

const HOST = 'http://localhost:3000';

const request = (
  path,
  { navigation = false, errorText = 'net::ERR_ABORTED', method = 'POST' } = {},
) => ({
  url: () => `${HOST}${path}`,
  method: () => method,
  resourceType: () => (navigation ? 'document' : 'fetch'),
  isNavigationRequest: () => navigation,
  failure: () => ({ errorText }),
});
const step = (options) => request('/sign-up', options);
const signIn = () => request('/auth/sign-in', { navigation: true });

/** A stand-in for the page: what happens on it, in the order given. */
function problemsAfter(...events) {
  const page = new EventEmitter();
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

test('our own mark in the menu may be dropped too, but not when it is missing or broken', () => {
  const get = (path, options) => request(path, { method: 'GET', ...options });
  const mark = '/_next/static/media/logo-mark.1u10_mvyo-n_j.svg';
  assert.deepEqual(problemsAfter(['requestfailed', get(mark)]), []);
  assert.equal(problemsAfter(['response', get(mark), 404]).length, 1);
  assert.equal(
    problemsAfter(['requestfailed', get(mark, { errorText: 'net::ERR_FAILED' })]).length,
    1,
  );
  const other = '/_next/static/media/home.1u10_mvyo.webp';
  assert.deepEqual(problemsAfter(['requestfailed', get(other)]), left(other));
});

test('a font of the PDF viewer may be dropped, and one that is broken is told', () => {
  const font = (url, errorText) => ({ ...request('', { errorText }), url: () => url });
  const own = 'chrome://resources/fonts/roboto.woff2';
  assert.deepEqual(problemsAfter(['requestfailed', font(own)]), []);
  assert.equal(problemsAfter(['requestfailed', font(own, 'net::ERR_FAILED')]).length, 1);
  const ours = `${HOST}/fonts/chrome://roboto.woff2`;
  assert.equal(problemsAfter(['requestfailed', font(ours)]).length, 1);
});

test('leaving a page may drop the count of the bell, but nothing else of it', () => {
  const path = '/learner-api/me/notifications/unopened';
  const get = (address, options) => request(address, { method: 'GET', ...options });
  assert.deepEqual(problemsAfter(['requestfailed', get(path)]), []);
  assert.equal(problemsAfter(['requestfailed', get('/learner-api/me/notifications')]).length, 1);
  assert.equal(problemsAfter(['requestfailed', request(path)]).length, 1);
  assert.equal(
    problemsAfter(['requestfailed', get(path, { errorText: 'net::ERR_FAILED' })]).length,
    1,
  );
  assert.equal(problemsAfter(['response', get(path), 500]).length, 1);
});

test('leaving a finished course may drop what it earned, but not a refusal', () => {
  const get = (address, options) => request(address, { method: 'GET', ...options });
  for (const what of ['certificate', 'badges?lms=north']) {
    const path = `/learner-api/me/courses/north-1/${what}`;
    assert.deepEqual(problemsAfter(['requestfailed', get(path)]), []);
    assert.equal(problemsAfter(['response', get(path), 500]).length, 1);
  }
  const other = '/learner-api/me/courses/north-1/badges/more';
  assert.deepEqual(problemsAfter(['requestfailed', get(other)]), left(other));
});

test("leaving a company's sign-in page may drop its look, but not a picture or a refusal", () => {
  const path = '/learner-api/companies/north-1/look';
  const get = (address, options) => request(address, { method: 'GET', ...options });
  assert.deepEqual(problemsAfter(['requestfailed', get(path)]), []);
  assert.equal(problemsAfter(['response', get(path), 500]).length, 1);
  assert.equal(
    problemsAfter(['requestfailed', get(path, { errorText: 'net::ERR_FAILED' })]).length,
    1,
  );
  const photo = '/learner-api/companies/north-1/sign-in?v=1';
  assert.deepEqual(problemsAfter(['requestfailed', get(photo)]), left(photo));
});
