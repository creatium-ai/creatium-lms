import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { readCourses } from '../reminders/learner.mjs';

const ORIGIN = 'https://learn.example';
const SCHOOL = '65a86b38-2a1a-451d-988b-0ea7431f39e0';

// Run only the bundled isolated-world function. Nothing is fetched from an external site.
function browser() {
  const state = { origin: ORIGIN, school: SCHOOL, requests: [], status: 200, mainFrame: {} };
  const page = {
    get mainFrame() {
      return state.mainFrame;
    },
    getURL: () => state.origin + '/learner',
    isDestroyed: () => false,
    executeJavaScriptInIsolatedWorld: (world, [script]) => {
      assert.equal(world, 1001);
      return runInNewContext(script.code, {
        localStorage: { getItem: (key) => (key === 'lms_open' ? state.school : null) },
        AbortSignal: { timeout: () => ({}) },
        fetch: async (url, options) => {
          state.requests.push({ url, options });
          return {
            ok: state.status === 200,
            status: state.status,
            headers: { get: (name) => (name === 'retry-after' ? '3600' : null) },
            json: async () => ({
              items: [
                {
                  course: { title: 'Private', id: 'test' },
                  description: 'Also private',
                  dueAt: null,
                },
              ],
              nextCursor: state.requests.length === 1 ? 'a&b' : null,
            }),
          };
        },
      });
    },
  };
  return { state, read: () => readCourses(page, ORIGIN) };
}

test('scopes every page to the active school and strips private content', async () => {
  const { state, read } = browser();
  const snapshot = await read();
  assert.equal(snapshot.id, SCHOOL);
  assert.equal(snapshot.items.length, 2);
  assert.equal(snapshot.items[0].course.id, 'test');
  assert.ok(!('title' in snapshot.items[0].course));
  assert.ok(!('description' in snapshot.items[0]));
  const path = '/learner-api/me/courses?lms=' + SCHOOL;
  assert.deepEqual(
    state.requests.map(({ url }) => url),
    [path, path + '&cursor=a%26b'],
  );
  for (const { options } of state.requests) {
    assert.equal(options.mode, 'same-origin');
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
  }
});

test('blocks foreign sites, missing identities and malformed LMS ids before reading', async () => {
  const { state, read } = browser();
  state.origin = 'https://elsewhere.invalid';
  assert.equal(await read(), null);
  state.origin = ORIGIN;
  state.school = null;
  assert.equal(await read(), null);
  state.school = 'somewhere#fake';
  assert.equal(await read(), null);
  assert.equal(state.requests.length, 0);
});

test('rejects an expired identity or navigation that races the response', async () => {
  const { state, read } = browser();
  state.status = 403;
  assert.equal(await read(), null);
  state.status = 200;
  const pending = read();
  state.mainFrame = {};
  assert.equal(await pending, null);
  const moving = read();
  state.school = 'another';
  assert.equal(await moving, null);
});

test('distinguishes transient failures from sign-out', async () => {
  const { state, read } = browser();
  for (const status of [429, 503]) {
    state.status = status;
    await assert.rejects(read, { message: 'Unavailable', retryAfter: '3600' });
  }
  state.status = 401;
  assert.equal(await read(), null);
});
