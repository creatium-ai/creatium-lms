import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { companyBase } from '../src/company.ts';
import { choose, empty, update } from '../src/home.ts';
import { lookup } from '../src/look.ts';
import { lookFailed, restoreHome, savedHome } from '../src/saved.ts';

const origin = 'https://learn.example';
const address = origin + '/harbor';
const entry = address + '/learner';
const site = { address, name: 'Evening classes' };
const saved = JSON.stringify({ ...site, entry });
const absent = { error: { code: 'not_found' } };

test('a scanned company opens at its learner entry after restart, including for admins', () => {
  const trial = choose(empty, entry, address);
  assert.equal(savedHome(trial), undefined);
  const opened = update(update(trial, site), trial.site, true);
  const json = savedHome(opened);
  assert.equal(json, saved);
  const home = restoreHome(json);
  assert.equal(home.opened, true);
  assert.equal(home.site.address, address);
  assert.equal(home.entry, entry);
  assert.equal(home.recheck, true);
  assert.equal(savedHome(home), saved);
});

test('only the exact learner entry for this home can be saved or restored', () => {
  const home = restoreHome(JSON.stringify(site));
  assert.equal(home.entry, undefined);
  assert.equal(home.opened, true);
  assert.equal(home.recheck, true);
  for (const bad of [
    'https://other.example/harbor/learner',
    origin + '/bay/learner',
    origin + '/account/lms/open?address=harbor',
    address + '/admin',
    entry + '?next=admin',
    entry + '#',
    entry + '/',
    42,
  ]) {
    assert.equal(JSON.parse(savedHome({ ...home, entry: bad })).entry, undefined);
    assert.equal(restoreHome(JSON.stringify({ ...site, entry: bad })).entry, undefined);
  }
  assert.equal(savedHome({ ...home, site: { address: entry + '/course' } }), undefined);
});

function response(url, status, body) {
  return Object.defineProperty(globalThis.Response.json(body, { status }), 'url', { value: url });
}

async function refresh(t, fetch) {
  t.mock.method(globalThis, 'fetch', fetch);
  let home = restoreHome(saved);
  const fail = (missing) => (home = lookFailed(home, missing));
  const stop = lookup(companyBase(address), () => home.site, assert.fail, fail);
  await setImmediate();
  stop();
  t.mock.restoreAll();
  return savedHome(home);
}

test('only a missing company from the expected look URL clears storage', async (t) => {
  assert.equal(await refresh(t, (url) => response(url, 404, absent)), null);
  assert.equal(await refresh(t, (url) => response(url, 500, absent)), saved);
  assert.equal(await refresh(t, (url) => response(url, 404, {})), saved);
  assert.equal(await refresh(t, () => response(origin, 404, absent)), saved);
  assert.equal(await refresh(t, () => Promise.reject(new Error('offline'))), saved);
});

test('a late 404 after a timeout leaves the saved home in place', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let finish;
  t.mock.method(
    globalThis,
    'fetch',
    (url) =>
      new Promise((resolve) => {
        finish = () => resolve(response(url, 404, absent));
      }),
  );
  let home = restoreHome(saved);
  const fail = (missing) => (home = lookFailed(home, missing));
  const stop = lookup(companyBase(address), () => home.site, assert.fail, fail);
  t.mock.timers.tick(5000);
  finish();
  await setImmediate();
  stop();
  assert.equal(savedHome(home), saved);
});
