import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { backgroundCourses } from '../background/reader.mjs';
import { readCourses } from '../reminders/learner.mjs';

const ORIGIN = 'https://learn.example';
const SCHOOL = '65a86b38-2a1a-451d-988b-0ea7431f39e0';

// Run only the bundled isolated-world function. Nothing is fetched from an external site.
function browser(batch) {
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
            json:
              batch ??
              (async () => ({
                items: [
                  {
                    course: { title: 'Private', id: 'test' },
                    description: 'Also private',
                    dueAt: null,
                  },
                ],
                nextCursor: state.requests.length === 1 ? 'a&b' : null,
              })),
          };
        },
      });
    },
  };
  return { state, read: (titles) => readCourses(page, ORIGIN, titles) };
}

function schedule(batch) {
  const { read } = browser(batch);
  return read(true);
}

function background(batch) {
  const request = async () => ({ ok: true, status: 200, json: batch });
  return backgroundCourses(request, ORIGIN, SCHOOL);
}

for (const load of [schedule, background]) {
  test(load.name + ' reads all 1,251 courses and keeps only the fields it needs', async () => {
    let calls = 0;
    const result = await load(() => {
      const start = calls++ * 25;
      const items = Array.from({ length: start === 1250 ? 1 : 25 }, (_, index) => ({
        course: { id: String(start + index), title: 'Course', description: 'Details' },
      }));
      return { items, nextCursor: calls < 51 ? String(calls) : null };
    });
    assert.equal(calls, 51);
    assert.equal(result.items.length, 1251);
    const last = result.items.at(-1).course;
    assert.equal(last.id, '1250');
    assert.equal(last.title, load === schedule ? 'Course' : undefined);
    assert.ok(!('description' in last));
  });

  test(load.name + ' rejects an incomplete list as soon as a cursor repeats', async () => {
    const cursors = ['one', 'two', 'one'];
    let calls = 0;
    await assert.rejects(load(() => ({ items: [], nextCursor: cursors[calls++] })));
    assert.equal(calls, 3);
  });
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
