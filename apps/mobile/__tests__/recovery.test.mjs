import assert from 'node:assert/strict';
import test from 'node:test';
import { pageCompany, publicLook } from '../src/company.ts';
import { cancel, choose, decide, empty, update } from '../src/home.ts';
import { switchPlace } from '../src/switch.ts';

const address = 'https://learn.example/harbor';
const saved = { site: { address }, opened: true };

test('another LMS takes the place of the saved one only once it opens', () => {
  const next = 'https://other.example/';
  const asked = choose(saved, next, null);
  assert.deepEqual(asked, { ...saved, pending: next });
  assert.deepEqual(decide(asked, false), saved);
  const trial = decide(asked, true);
  assert.deepEqual(trial, { site: { address: next }, opened: false, previous: saved.site });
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
  const start = decide(choose(saved, 'https://learn.example/bay', null), true);
  const look = publicLook(start.site, { name: 'Harbor' });
  const trial = update(start, look);
  const page = (slug, at = url) => pageCompany(trial.site, at, slug);
  assert.equal(page('Home \u00b7 Harbor'), false);
  assert.equal(page('harbor'), false);
  assert.equal(page(undefined), false);
  assert.equal(page('bay'), true);
  assert.equal(page('bay', address), false);
  assert.equal(page('bay', 'https://other.example/bay'), false);
  assert.equal(page(undefined, start.site.address), true);
  assert.equal(update(trial, trial.site, page('bay')).opened, true);
  const late = update(start, start.site, page('harbor'));
  assert.equal(update(late, look).opened, false);
  assert.equal(late.previous, saved.site);
});

test('scanning the LMS in use again changes nothing', () => {
  assert.equal(choose(saved, address, null), saved);
});

test('the switch button stands in the corner until the site shows its own account menu', () => {
  assert.equal(switchPlace('https://auth.example/realms/lms', address), 'corner');
  assert.equal(switchPlace(address, address, 'Sign in · Example'), 'corner');
  assert.equal(switchPlace(address, address, 'Home · Example'), 'beside');
  assert.equal(switchPlace('https://learn.example/auth/sign-in', address), 'corner');
  assert.equal(switchPlace('https://learn.example/sign-in', address), 'corner');
  const admin = 'https://learn.example/admin';
  assert.equal(switchPlace(admin, 'https://learn.example/', 'You are signed out'), 'corner');
  assert.equal(switchPlace(admin, address, 'Home · Example'), 'beside');
  for (const home of [address, address + '/', address + '?a=1', 'https://learn.example/learner']) {
    assert.equal(switchPlace(home, address), 'beside');
  }
  for (const other of ['https://learn.example/learner/courses/1', 'about:blank', '']) {
    assert.equal(switchPlace(other, address), undefined);
  }
});

test('a page title and repeated loads cannot confirm a company without its public look', () => {
  const trial = decide(choose(saved, address + '-new', null), true);
  const page = { ...trial.site, name: 'Page not found' };
  const loaded = update(update(trial, page, true), page, true);
  assert.equal(loaded.opened, false);
  for (const raw of [undefined, null, {}, { name: '<invalid>' }]) {
    assert.equal(update(loaded, publicLook(loaded.site, raw)).opened, false);
  }
  const confirmed = update(loaded, publicLook(loaded.site, { name: 'Harbor' }));
  assert.equal(confirmed.opened, true);
  assert.equal(confirmed.site.name, 'Harbor');
});

test('an address without a company needs only a page load', () => {
  const site = { address: 'https://work.example/' };
  const trial = { site, opened: false };
  assert.equal(update(trial, site, true).opened, true);
});

test('going offline before either company check finishes preserves the previous LMS', () => {
  const trial = decide(choose(saved, address + '-new', null), true);
  const look = publicLook(trial.site, { name: 'Harbor' });
  const branded = update(trial, look);
  const loaded = update(trial, trial.site, true);
  assert.equal(update(branded, trial.site, true, true).opened, false);
  assert.equal(update(loaded, look, false, true).opened, false);
});
