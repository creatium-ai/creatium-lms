import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { URL } from 'node:url';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { scanAddress } from '../src/address.ts';
import { companyBase } from '../src/company.ts';
import { cancel, choose, decide, empty, retrySetup, update } from '../src/home.ts';
import { lookup } from '../src/look.ts';
import { verification } from '../src/verify.ts';

const origin = 'https://learn.example';
const address = origin + '/harbor';
const entry = address + '/learner';
const site = { address };
const name = 'Evening classes';
const page = origin + '/learner';

test('the scanner points to Phone app on the home page', () => {
  const scanner = readFileSync(new URL('../src/Scanner.tsx', import.meta.url), 'utf8');
  assert.match(scanner, /Phone app at the top of the home page/);
});

test('a learner scan opens the full URL and saves only the company home', () => {
  const pending = choose(empty, scanAddress(entry), null);
  assert.equal(pending.pending, entry);
  const trial = decide(pending, true);
  assert.equal(trial.entry, entry);
  const opened = update(update(trial, site, true), { ...site, name });
  assert.equal(opened.opened, true);
  assert.deepEqual(opened.site, { address, name });
  assert.equal(opened.entry, entry);
  const saved = { site, opened: true };
  const again = choose(saved, entry, address);
  assert.equal(again.entry, entry);
  assert.deepEqual(cancel(again), saved);
  for (const bad of [
    entry + '/',
    entry + '?x',
    entry + '#',
    address + '//learner',
    page + '/learner',
    address + '/LEARNER',
    address + '/other/learner',
  ]) {
    assert.equal(scanAddress(bad), null);
  }
});

async function activeRow(active) {
  const check = verification(site);
  let script;
  check.start(page, (value) => (script = value), assert.fail);
  const location = new URL(page);
  const reply = new Promise((resolve) => (location.replace = resolve));
  class DOMParser {
    parseFromString() {
      return {
        querySelector(selector) {
          assert.match(selector, /aria-current="true"/);
          assert.match(selector, /data-address/);
          return { textContent: active };
        },
      };
    }
  }
  const fetch = async (url, options) => {
    assert.equal(url, '/account/lms');
    assert.equal(options.mode, 'same-origin');
    return { ok: true, text: () => '' };
  };
  runInNewContext(script, { location, fetch, DOMParser });
  const result = await reply;
  let match;
  assert.equal(
    check.answer(result, page, (value) => (match = value)),
    true,
  );
  assert.equal(check.answer(result, page, assert.fail), false);
  return match;
}

test('only the active account address confirms a shared learner page', async () => {
  assert.equal(await activeRow('learn.example/harbor'), true);
  assert.equal(await activeRow('learn.example/bay'), false);
  assert.equal(await activeRow('other.example/harbor'), false);
  assert.equal(await activeRow(''), false);
});

test('a timeout fails setup and retry needs a fresh lookup and page at the same address', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const base = companyBase(address);
  const calls = t.mock.method(globalThis, 'fetch', () => new Promise(() => {}));
  let trial = update(choose(empty, entry, address), site, true);
  const save = (next) => (trial = update(trial, next));
  const fail = () => (trial = { ...trial, failed: true });
  const stop = lookup(base, () => trial.site, save, fail);
  t.mock.timers.tick(5000);
  assert.equal(trial.failed, true);
  assert.equal(trial.opened, false);
  assert.equal(calls.mock.calls[0].arguments[1].signal.aborted, true);
  stop();
  const retry = retrySetup(trial);
  assert.notEqual(retry.attempt, trial.attempt);
  assert.equal(retry.entry, entry);
  assert.equal(retry.site.address, address);
  trial = retry;
  calls.mock.mockImplementation(async (url) => {
    const response = globalThis.Response.json({ name });
    return Object.defineProperty(response, 'url', { value: url });
  });
  lookup(base, () => trial.site, save, fail);
  await setImmediate();
  assert.equal(calls.mock.callCount(), 2);
  assert.equal(trial.opened, false);
  assert.equal(update(trial, site, true).opened, true);
});
