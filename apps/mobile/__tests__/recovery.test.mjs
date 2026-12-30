import assert from 'node:assert/strict';
import test from 'node:test';
import { pageCompany, publicLook } from '../src/company.ts';
import { cancel, checked, choose, decide, empty, retrySetup, update } from '../src/home.ts';
import { switchPlace } from '../src/switch.ts';

const beside = 'beside';
const corner = 'corner';
const origin = 'https://learn.example';
const address = origin + '/harbor';
const bay = origin + '/bay';
const active = 'harbor';
const name = 'Harbor';
const other = 'bay';
const saved = { site: { address }, opened: true };

function switchTo(target) {
  return decide(checked(choose(saved, target, null), active, null), true);
}

test('Back opens the old company again and waits for its account row', () => {
  const trial = switchTo(bay);
  const back = cancel({ ...trial, failed: true });
  assert.equal(back.opened, false);
  assert.equal(back.entry, origin + '/account/lms/open?address=harbor&to=%2Flearner');
  assert.equal(back.previous, saved.site);
  assert.equal(update(back, trial.site, true), back);
  assert.equal(update(back, back.site, true, true), back);
  const retry = retrySetup(back);
  assert.equal(retry.entry, back.entry);
  assert.deepEqual(update(retry, back.site, true), saved);
});

test('scanning the saved learner link after a web switch reopens it in a fresh view', () => {
  const entry = address + '/learner';
  const current = { ...saved, entry };
  const checking = choose(current, entry, address);
  assert.equal(checking.checking, entry);
  assert.deepEqual(checked(checking, active, address), current);
  const trial = checked(checking, other, address);
  assert.equal(trial.opened, false);
  assert.equal(trial.entry, entry);
  assert.notEqual(trial.slot, current.slot);
  const back = cancel(trial);
  assert.equal(back.site.address, bay);
  assert.deepEqual(update(back, back.site, true), current);
});

test('another LMS takes the place of the saved one only once it opens', () => {
  const next = 'https://other.example/';
  const asked = choose(saved, next, null);
  assert.deepEqual(asked, { ...saved, pending: next });
  assert.deepEqual(decide(asked, false), saved);
  const trial = decide(asked, true);
  assert.deepEqual(trial, {
    site: { address: next },
    opened: false,
    slot: 1,
    previous: saved.site,
  });
  const open = update(trial, trial.site, true);
  assert.equal(open.opened, true);
  assert.equal('previous' in open, false);
});

test('leaving a trial goes back to the LMS that stayed open under it', () => {
  const trial = decide(choose(saved, 'https://other.example/', null), true);
  assert.deepEqual(cancel(trial), saved);
  assert.deepEqual(choose(trial, address, null), saved);
  const second = decide(choose(trial, 'https://third.example/', null), true);
  assert.deepEqual(cancel(second), saved);
  assert.deepEqual(cancel({ site: { address }, opened: false }), empty);
});

test('a shared name cannot confirm the company after a redirect', () => {
  const url = 'https://learn.example/learner';
  const start = switchTo(bay);
  const look = publicLook(start.site, { name });
  const trial = update(start, look);
  const page = (slug, at = url) => pageCompany(trial.site, at, slug);
  assert.equal(page('Home \u00b7 Harbor'), false);
  assert.equal(page(active), false);
  assert.equal(page(undefined), false);
  assert.equal(page(other), true);
  assert.equal(page(other, address), false);
  assert.equal(page(other, 'https://other.example/bay'), false);
  assert.equal(page(undefined, start.site.address), true);
  assert.equal(update(trial, trial.site, page(other)).opened, true);
  const late = update(start, start.site, page(active));
  assert.equal(update(late, look).opened, false);
  assert.equal(late.previous, saved.site);
});

test('scanning the LMS in use again changes nothing', () => {
  const checking = choose(saved, address, null);
  assert.deepEqual(checked(checking, active, null), saved);
  assert.equal(checked(checking, undefined, null).pending, address);
});

test('if the account check times out, Back reloads the saved LMS without showing stale work', () => {
  const checking = choose(saved, bay, address);
  const trial = checked(checking, undefined, address);
  const back = cancel(trial);
  assert.equal(back.opened, false);
  assert.equal(back.site.address, address);
  assert.equal(back.previous, undefined);
  assert.notEqual(back.slot, trial.slot);
});

test('the switch button stands in the corner until the site shows its own account menu', () => {
  assert.equal(switchPlace('https://auth.example/realms/lms', address), corner);
  assert.equal(switchPlace(address, address, 'Sign in · Example'), corner);
  assert.equal(switchPlace(address, address, 'Home · Example'), beside);
  assert.equal(switchPlace('https://learn.example/auth/sign-in', address), corner);
  assert.equal(switchPlace('https://learn.example/sign-in', address), corner);
  const admin = 'https://learn.example/admin';
  assert.equal(switchPlace(admin, 'https://learn.example/', 'You are signed out'), corner);
  assert.equal(switchPlace(admin, address, 'Home · Example'), beside);
  for (const home of [address, address + '/', address + '?a=1', 'https://learn.example/learner']) {
    assert.equal(switchPlace(home, address), beside);
  }
  for (const other of ['https://learn.example/learner/courses/1', 'about:blank', '']) {
    assert.equal(switchPlace(other, address), undefined);
  }
});

test('a page title and repeated loads cannot confirm a company without its public look', () => {
  const trial = switchTo(address + '-new');
  const page = { ...trial.site, name: 'Page not found' };
  const loaded = update(update(trial, page, true), page, true);
  assert.equal(loaded.opened, false);
  for (const raw of [undefined, null, {}, { name: '\tinvalid' }]) {
    assert.equal(update(loaded, publicLook(loaded.site, raw)).opened, false);
  }
  const confirmed = update(loaded, publicLook(loaded.site, { name }));
  assert.equal(confirmed.opened, true);
  assert.equal(confirmed.site.name, name);
});

test('a confirmed page opens a single company without a public look', () => {
  const site = { address: 'https://work.example/' };
  const trial = { site, opened: false };
  assert.equal(update(trial, site, true).opened, true);
});

test('going offline before either company check finishes preserves the previous LMS', () => {
  const trial = switchTo(address + '-new');
  const look = publicLook(trial.site, { name });
  const branded = update(trial, look);
  const loaded = update(trial, trial.site, true);
  assert.equal(update(branded, trial.site, true, true).opened, false);
  assert.equal(update(loaded, look, false, true).opened, false);
});
