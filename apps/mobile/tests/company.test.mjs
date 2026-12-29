import assert from 'node:assert/strict';
import test from 'node:test';
import { restoreSite, companyBase, publicLook, pageName } from '../src/company.ts';
const origin = 'https://learn.example';
const address = origin + '/harbor/';
const base = '/learner-api/companies/harbor';
const name = 'Harbor Learning';
const icon = base + '/icon?v=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const site = { address };

test('company routes derive public branding from the exact home', () => {
  assert.equal(companyBase(address), origin + base);
  for (const path of [
    '/',
    '/sign-in',
    '/account',
    '/learner',
    '/auth',
    '/courses',
    '/harbor/lesson',
  ]) {
    assert.equal(companyBase(origin + path), undefined);
  }
  const branded = publicLook(site, { name, icon });
  assert.deepEqual(branded, { address, name, icon: origin + icon });
  assert.deepEqual(restoreSite(JSON.stringify(branded)), branded);
  assert.equal(publicLook(branded, { name, icon: null }).icon, null);
  assert.equal(
    publicLook(branded, { name, icon: 'https://other.example/icon' }).icon,
    origin + icon,
  );
});

test('invalid cache entries, arbitrary image URLs and unsafe names are discarded', () => {
  for (const data of [null, 'null', 'not json', '{}', '{"address":"file:///tmp"}']) {
    assert.equal(restoreSite(data), null);
  }
  for (const bad of [
    'https://other.example' + icon,
    origin + icon + '?more',
    origin + '/logo.png',
  ]) {
    assert.equal(restoreSite(JSON.stringify({ address, icon: bad })).icon, undefined);
  }
  for (const value of [
    '<b>Fake</b>',
    'email@example.org',
    'www.example.org',
    'bad\u202ename',
    42,
  ]) {
    assert.equal(publicLook(site, { name: value, icon }), site);
  }
});

test('only same-origin learner titles can fill in a missing name', () => {
  const title = 'Courses · ' + name;
  assert.equal(pageName(site, origin + '/courses', title), name);
  assert.equal(pageName(site, address, 'Sign in'), undefined);
  for (const path of ['/admin', '/auth/sign-in', '/account', '/sign-up']) {
    assert.equal(pageName(site, origin + path, title), undefined);
  }
  assert.equal(pageName(site, 'https://other.example', title), undefined);
});
