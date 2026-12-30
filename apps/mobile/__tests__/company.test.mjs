import assert from 'node:assert/strict';
import test from 'node:test';
import { openingIcon, restoreSite, companyBase, publicLook, pageName } from '../src/company.ts';
const courses = '/courses';
const origin = 'https://learn.example';
const address = origin + '/harbor/';
const base = '/learner-api/companies/harbor';
const name = 'Harbor Learning';
const icon = base + '/icon?v=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const site = { address };

test('a company can show its public icon before the look response or with a cached title', () => {
  assert.equal(openingIcon(site), origin + base + '/icon');
  assert.equal(openingIcon({ ...site, name }), origin + base + '/icon');
  assert.equal(openingIcon(publicLook(site, { name, icon })), origin + icon);
  const empty = publicLook(site, { name, icon: null });
  assert.equal(openingIcon(restoreSite(JSON.stringify(empty))), null);
  assert.equal(openingIcon({ address: origin + courses }), undefined);
});

test('company routes derive public branding from the exact home', () => {
  assert.equal(companyBase(address), origin + base);
  for (const path of [
    '/',
    '/sign-in',
    '/account',
    '/learner',
    '/auth',
    courses,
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
  for (const value of [42, '', '  ', 'bad\nname', '\ud800', 'x'.repeat(81)]) {
    assert.equal(publicLook(site, { name: value, icon }), site);
  }
});

test('a company color is kept for the next start, and only a real color', () => {
  const branded = publicLook(site, { name, icon, colors: { main: '#1F7A5C' } });
  assert.equal(branded.color, '#1F7A5C');
  assert.deepEqual(restoreSite(JSON.stringify(branded)), branded);
  const changed = publicLook(branded, { name, icon, colors: { main: '#7B2CBF' } });
  assert.equal(changed.color, '#7B2CBF');
  assert.equal('color' in publicLook(branded, { name, icon, colors: null }), false);
  for (const main of ['green', '#12345', 'url(https://other.example)', 7, null]) {
    assert.equal('color' in publicLook(site, { name, icon, colors: { main } }), false);
    assert.equal(restoreSite(JSON.stringify({ address, color: main })).color, undefined);
  }
});

test('unsafe text is never displayed or saved as the company name', () => {
  for (const value of ['<b>Fake</b>', 'email@example.org', 'www.example.org', 'bad\u202ename']) {
    const look = publicLook(site, { name: value, icon });
    assert.equal(look.name, address);
    assert.equal(look.icon, origin + icon);
    assert.deepEqual(restoreSite(JSON.stringify(look)), look);
  }
});

test('a company may have an at sign in its name', () => {
  assert.equal(publicLook(site, { name: 'Learn@Work' }).name, 'Learn@Work');
});

test('only same-origin learner titles can fill in a missing name', () => {
  const title = 'Courses · ' + name;
  assert.equal(pageName(site, origin + courses, title), name);
  assert.equal(pageName(site, address, 'Sign in'), undefined);
  for (const path of ['/admin', '/auth/sign-in', '/account', '/sign-up']) {
    assert.equal(pageName(site, origin + path, title), undefined);
  }
  assert.equal(pageName(site, 'https://other.example', title), undefined);
});
