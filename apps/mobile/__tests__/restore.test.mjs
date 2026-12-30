import assert from 'node:assert/strict';
import test from 'node:test';
import { publicLook } from '../src/company.ts';
import { checked, choose, decide, retrySetup, update } from '../src/home.ts';
import { lookFailed, rechecked, restoreHome, savedHome } from '../src/saved.ts';
import { signIn } from './sign-in.mjs';

const address = 'https://learn.example/harbor';
const entry = address + '/learner';
const other = 'https://learn.example/bay';
const site = { address, name: 'Evening classes' };
const json = JSON.stringify({ ...site, entry });
const current = { site, entry, opened: true };

test('a company error page cannot replace a working LMS', () => {
  for (const url of [address, entry]) {
    const trial = update(
      choose({ site: { address: 'https://old.example/' }, opened: true }, url, address),
      site,
    );
    const result = update(trial, site, signIn(site, url, null));
    assert.equal(savedHome(result), undefined);
    assert.equal(result.previous, trial.previous);
    assert.equal(signIn(site, url, '/bay'), false);
    assert.equal(signIn(site, url), true);
  }
});

test('a failed account check keeps the saved entry for retry', () => {
  const failed = rechecked(restoreHome(json), false);
  assert.equal(failed.failed, true);
  assert.equal(savedHome(failed), json);
  const retry = retrySetup(failed);
  assert.equal(retry.failed, false);
  assert.equal(retry.recheck, true);
  assert.equal(retry.entry, entry);
  assert.equal(rechecked(retry, true).recheck, false);
  assert.equal(rechecked(retry, false, 'bay').site, null);
});

test('only a six-digit company color reaches the restored screen', () => {
  const color = '#456789';
  const branded = publicLook(site, { ...site, colors: { main: color } });
  assert.equal(restoreHome(savedHome({ ...current, site: branded })).site.color, color);
  assert.equal(restoreHome(JSON.stringify({ ...site, color: 'red' })).site.color, undefined);
  assert.equal(publicLook(site, { ...site, colors: { main: '#123' } }).color, undefined);
});

test('going offline before, during or after the account check keeps the same page', () => {
  assert.equal(choose(current, other, address, true), current);
  const checking = choose(current, other, address);
  assert.deepEqual(checked(checking, undefined, address, true), current);
  const prompt = checked(checking, 'harbor', null);
  assert.deepEqual(decide(prompt, true, true), current);
  assert.equal(checked(checking, 'harbor', address).previous, site);
});

test('a color the company took away is gone after the next start', () => {
  const branded = { ...current, site: publicLook(site, { ...site, colors: { main: '#1F7A5C' } }) };
  const next = update(branded, publicLook(branded.site, { ...site, colors: null }));
  assert.equal(restoreHome(savedHome(next)).site.color, undefined);
});

test('a color too light for our words is left out', () => {
  for (const main of ['#FDFBF7', '#C9D645', '#8A8A8A']) {
    assert.equal(publicLook(site, { ...site, colors: { main } }).color, undefined);
  }
  assert.equal(publicLook(site, { ...site, colors: { main: '#7B2CBF' } }).color, '#7B2CBF');
});

test('a new link on the same host goes through setup after the saved company is cleared', () => {
  const checking = choose(restoreHome(json), other, null);
  for (const home of [lookFailed(checking, true), rechecked(checking, false, 'bay')]) {
    assert.equal(savedHome(home), null);
    assert.equal(home.pending, other);
    const trial = decide(home, true);
    assert.equal(trial.site.address, other);
    assert.equal(trial.previous, undefined);
    assert.equal(trial.opened, false);
  }
});
