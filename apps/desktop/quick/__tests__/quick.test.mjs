import assert from 'node:assert/strict';
import test from 'node:test';
import { URL, URLSearchParams } from 'node:url';
import { runInNewContext } from 'node:vm';
import { DEFAULT, Latest, Shortcut } from '../shortcut.mjs';
import { lookup, search } from '../search.mjs';
import { company, courseId, data, itemId, other } from './fixture.mjs';

test('a conflict never releases the previous shortcut and disabling removes only ours', () => {
  const actions = [];
  const api = {
    register: (key) => {
      actions.push(key);
      return key === DEFAULT;
    },
    unregister: (key) => actions.push('release ' + key),
  };
  const keys = new Shortcut(
    api,
    () => {},
    (key) => actions.push(key),
  );
  assert.match(keys.set('CommandOrControl+Alt+Z'), /in use/);
  assert.equal(keys.key, null);
  assert.equal(keys.set(DEFAULT, false), '');
  assert.match(keys.set('CommandOrControl+Shift+X'), /in use/);
  assert.equal(keys.key, DEFAULT);
  assert.equal(keys.set(null), '');
  assert.deepEqual(actions, [
    'CommandOrControl+Alt+Z',
    DEFAULT,
    'CommandOrControl+Shift+X',
    null,
    'release ' + DEFAULT,
  ]);
  assert.ok(keys.set('Tab'));
});
test('saving failed: roll back registration', () => {
  const released = [];
  const keys = new Shortcut(
    { register: () => true, unregister: (key) => released.push(key) },
    () => {},
    () => {
      throw new Error();
    },
  );
  assert.ok(keys.set(DEFAULT));
  assert.deepEqual(released, [DEFAULT]);
  assert.equal(keys.key, null);
});
test('an old answer loses to later input and dismissal', async () => {
  const latest = new Latest();
  for (const dismiss of [false, true]) {
    const { promise, resolve } = Promise.withResolvers();
    const old = latest.run(() => promise);
    if (dismiss) {
      latest.clear();
    } else {
      await latest.run(() => ['current']);
    }
    resolve(['old']);
    assert.equal(await old, undefined);
    assert.deepEqual(latest.answer, dismiss ? null : ['current']);
  }
});
const origin = 'https://example.org';
function setup(status) {
  return {
    location: { origin },
    localStorage: { getItem: () => company },
    async fetch(path, options) {
      assert.equal(options.redirect, 'error');
      assert.equal(options.mode, 'same-origin');
      const url = new URL(path, origin);
      assert.equal(url.searchParams.get('lms'), company);
      const body = data(url.pathname.slice('/learner-api/me/'.length));
      return { ok: status === 200, status, json: async () => body };
    },
  };
}
const words = 'Safety';
test('Quick open offers the saved home only for a signed-in LMS without a window', async () => {
  const saved = { data: { id: company } };
  assert.deepEqual(await search({ saved }, words), { rows: [{ title: 'Open' }] });
  saved.data.signedOut = true;
  assert.equal(await search({ saved }, words), null);
  assert.equal(await search({ saved: { data: {} } }, words), null);
  assert.equal(await search(undefined, words), null);
});

test('Quick open runs the bundled lookup in the learner frame without browser globals in Node', async () => {
  const scope = {
    ...setup(200),
    URLSearchParams,
    AbortController: globalThis.AbortController,
    AbortSignal: globalThis.AbortSignal,
  };
  const webContents = {
    getURL: () => origin + '/learner',
    isDestroyed: () => false,
    mainFrame: {},
    executeJavaScriptInIsolatedWorld(world, [script]) {
      assert.equal(world, 1002);
      return runInNewContext(script.code, scope);
    },
  };
  const win = { webContents, isDestroyed: () => false };
  const result = await search({ origin, win }, words);
  assert.equal(result.id, company);
  assert.equal(result.rows[0].itemId, itemId);
});

test('Quick open stops before requesting a course cursor twice', async () => {
  const scope = setup(200);
  const cursors = ['one', 'two', 'one'];
  let calls = 0;
  scope.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ items: [], nextCursor: cursors[calls++] }),
  });
  assert.deepEqual(await lookup({ origin, words: '' }, scope), { offline: true });
  assert.equal(calls, 3);
});

test('only open lessons from this learner and no expired courses', async () => {
  const scope = setup(200);
  const result = await lookup({ origin, words }, scope);
  assert.deepEqual(
    result.rows.map((hit) => hit.itemId),
    [itemId, null, other],
  );
  assert.equal(result.rows[0].kind, 'Continue');
  const selection = { id: company, courseId, itemId };
  assert.equal((await lookup({ origin, selection }, scope)).rows, true);
  assert.equal(
    (await lookup({ origin, selection: { ...selection, itemId: other } }, scope)).rows,
    false,
  );
  assert.equal(await lookup({ origin, selection: { ...selection, id: other } }, scope), null);
});
test('sign-out, server failure, and session change while loading', async () => {
  assert.equal(await lookup({ origin, words }, setup(401)), null);
  assert.deepEqual(await lookup({ origin, words }, setup(503)), { offline: true });
  const scope = setup(200);
  const answer = lookup({ origin, words }, scope);
  scope.localStorage.getItem = () => null;
  assert.equal(await answer, null);
  assert.equal(await lookup({ origin, words }, scope), null);
});
