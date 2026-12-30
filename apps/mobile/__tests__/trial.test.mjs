import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { URL } from 'node:url';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { scanAddress } from '../src/address.ts';
import { companyBase } from '../src/company.ts';
import { cancel, checked, choose, decide, empty, retrySetup, update } from '../src/home.ts';
import { lookup } from '../src/look.ts';
import { lookFailed, rechecked, restoreHome, savedHome } from '../src/saved.ts';
import { signIn } from './sign-in.mjs';
import { verification } from '../src/verify.ts';

const origin = 'https://learn.example';
const address = origin + '/harbor';
const learner = '/learner';
const entry = address + learner;
const site = { address };
const name = 'Evening classes';
const page = origin + learner;
const changed = 'learn.example/bay';

const mockFetch = (t, fetch) => t.mock.method(globalThis, 'fetch', fetch);

function lookResponse(url, body = { name }) {
  assert.equal(url, origin + '/learner-api/companies/harbor/look');
  const response = body instanceof globalThis.Response ? body : globalThis.Response.json(body);
  return Object.defineProperty(response, 'url', { value: url });
}

test('the scanner names the button on a computer', () => {
  const scanner = readFileSync(new URL('../src/Scanner.tsx', import.meta.url), 'utf8');
  assert.ok(scanner.includes('Open your LMS on a computer, select Mobile app, and scan the code.'));
});

test('the package and workflow use the same feature name', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.match(JSON.parse(read('../package.json')).description, /mobile app/i);
  assert.match(read('../../../.github/workflows/mobile-test.yml'), /^name: Mobile app\r?$/m);
});

test('a valid name that looks like a link uses the address and completes setup', async (t) => {
  const body = { name: 'www.example.org', icon: null };
  mockFetch(t, async (url) => lookResponse(url, body));
  let trial = update(choose(empty, entry, address), site, true);
  const save = (next) => (trial = update(trial, next));
  lookup(companyBase(address), () => trial.site, save, assert.fail);
  await setImmediate();
  assert.equal(trial.site.name, address);
  assert.equal(trial.opened, true);
});

function signedOutTrial() {
  const pending = choose(empty, scanAddress(entry), null);
  assert.equal(pending.pending, entry);
  let trial = decide(pending, true);
  assert.equal(trial.entry, entry);
  const match = signIn(trial.site, trial.entry);
  assert.equal(match, true);
  trial = update(trial, trial.site, match);
  assert.equal(trial.loaded, true);
  assert.equal(trial.opened, false);
  return trial;
}

test('a signed-out learner scan needs the matching sign-in page and public look', async (t) => {
  let trial = signedOutTrial();
  mockFetch(t, async (url) => lookResponse(url));
  const save = (next) => (trial = update(trial, next));
  lookup(companyBase(trial.site.address), () => trial.site, save, assert.fail);
  await setImmediate();
  assert.equal(trial.opened, true);
  assert.equal(trial.site.name, name);
  assert.equal(trial.entry, entry);
});

test('a site that returns HTML for the public look cannot be saved', async (t) => {
  let trial = signedOutTrial();
  const headers = { 'content-type': 'text/html' };
  mockFetch(t, async (url) => lookResponse(url, new globalThis.Response('Sign in', { headers })));
  const fail = (missing) => (trial = lookFailed(trial, missing));
  lookup(companyBase(address), () => trial.site, assert.fail, fail);
  await setImmediate();
  assert.equal(trial.failed, true);
  assert.equal(savedHome(trial), undefined);
});

test('a different company sign-in page cannot confirm a scan', () => {
  for (const url of [origin + '/bay/learner', 'https://other.example/harbor/learner']) {
    let accepted;
    verification(site).start(url, assert.fail, (match) => (accepted = match));
    assert.equal(accepted, false);
  }
});

test('a scan keeps the old home until the new entry opens', () => {
  const saved = { site, opened: true };
  const again = checked(choose(saved, entry, address), 'harbor', address);
  assert.equal(again.entry, entry);
  const back = cancel(again);
  assert.deepEqual(update(back, back.site, true), saved);
  for (const bad of [
    entry + '/',
    entry + '?x',
    entry + '#',
    address + '//learner',
    page + learner,
    address + '/LEARNER',
    address + '/other/learner',
  ]) {
    assert.equal(scanAddress(bad), null);
  }
});

async function activeRow(active, done, message = false) {
  const check = verification(site);
  let script, match;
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
    return { ok: true, text: () => '<main></main>' };
  };
  const document = { querySelector: (selector) => selector === 'main#learner-main' || message };
  runInNewContext(script, { location, document, fetch, DOMParser });
  assert.equal(check.answer(await reply, page, done ?? ((value) => (match = value))), true);
  assert.equal(check.answer(await reply, page, assert.fail), false);
  return match;
}

test('the account row supplies the company to restore after a web switch', async () => {
  const current = { site, entry, opened: true };
  const checking = choose(current, entry, address);
  let trial;
  await activeRow(changed, (_, slug) => (trial = checked(checking, slug, address)));
  assert.equal(trial.opened, false);
  assert.equal(cancel(trial).site.address, origin + '/bay');
});

test('only the active account address confirms a shared learner page', async () => {
  const row = 'learn.example/harbor';
  assert.equal(await activeRow(row), true);
  assert.equal(await activeRow(row, undefined, true), false);
  assert.equal(await activeRow(changed), false);
  assert.equal(await activeRow('other.example/harbor'), false);
  assert.equal(await activeRow(''), false);
});

test('only a different active company clears a restored session on a shared page', async () => {
  const json = JSON.stringify({ address, entry });
  for (const row of ['learn.example/harbor', changed, 'other.example/harbor', '']) {
    let home = restoreHome(json);
    assert.equal(home.opened, true);
    assert.equal(home.recheck, true);
    await activeRow(row, (match, slug) => (home = rechecked(home, match, slug)));
    assert.equal(home.opened, row !== changed);
    assert.equal(savedHome(home), row === changed ? null : json);
  }
});

test('a timeout fails setup and retry needs a fresh lookup and page at the same address', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const base = companyBase(address);
  const calls = mockFetch(t, () => new Promise(() => {}));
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
  calls.mock.mockImplementation(async (url) => lookResponse(url));
  lookup(base, () => trial.site, save, fail);
  await setImmediate();
  assert.equal(calls.mock.callCount(), 2);
  assert.equal(trial.opened, false);
  assert.equal(update(trial, site, true).opened, true);
});
