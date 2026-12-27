import assert from 'node:assert/strict';
import test from 'node:test';
import { emailLink, fromArguments } from '../link.mjs';

const address = 'https://learn.example.org/team';
const id = '92e82ca8-98d9-435e-a496-4d0bd7e45bf0';
const route = '/courses/' + id;
const link = (site, path) =>
  'yourlms://open?site=' + encodeURIComponent(site) + '&path=' + encodeURIComponent(path);

test('the saved root matches its origin without a slash but never another company', () => {
  const origin = 'https://learn.example.org';
  const raw = link(origin, '/learner');
  assert.equal(emailLink(raw, [origin + '/']).address, origin + '/');
  assert.equal(emailLink(raw, [address]), null);
  assert.equal(emailLink(link(origin + '/team/..', route), [origin + '/']), null);
});

test('exact saved company and a learner route are both required, including on a second launch', () => {
  const raw = link(address, route);
  assert.equal(fromArguments(['app', raw, '--flag']), raw);
  assert.deepEqual(emailLink(raw, [address]), {
    address,
    route,
    href: 'https://learn.example.org' + route,
  });
  assert.equal(emailLink(raw, []), null);
  assert.equal(emailLink(raw, [address + '2']), null);
  assert.ok(emailLink(link(address, route + '/items/' + id), [address]));
});

test('rejects other companies, credentials, confusing encodings, extra parameters and redirects', () => {
  for (const site of [
    'https://learn.example.org',
    address + '/..',
    'https://learn.example.org.evil.invalid/team',
    'https://other@learn.example.org/team',
    'http://learn.example.org/team',
    'file:///tmp',
  ]) {
    assert.equal(emailLink(link(site, route), [address]), null);
  }
  for (const path of [
    '//other.invalid',
    'https://other.invalid',
    '/courses/../sign-in',
    '/logout',
    '/courses?go=x',
    '/courses/%2F',
    '/courses/#redirect',
    '/courses\\other',
    '/courses/123',
    '/courses\n',
  ]) {
    assert.equal(emailLink(link(address, path), [address]), null);
  }
  const raw = link(address, route);
  for (const bad of [
    raw + '#',
    raw + '&path=/courses',
    raw.replace('open?', 'fake@open?'),
    raw.replace('open?', 'open:80?'),
    'file:///course',
    'yourlms://open',
    null,
  ]) {
    assert.equal(emailLink(bad, [address]), null);
  }
});
