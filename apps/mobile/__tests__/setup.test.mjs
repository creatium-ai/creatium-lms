import test from 'node:test';
import assert from 'node:assert/strict';
import { URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { choose, decide, update } from '../src/home.ts';
import { restoreSite } from '../src/company.ts';
import { createRequire } from 'node:module';
import { setupAddress as desktop } from '../../../packages/contracts/desktop.mjs';
import { scanAddress, setupAddress, setupChoice, setupLink } from '../src/address.ts';

const confirm = 'confirm';
const home = 'https://learn.example:8443/harbor/';
const invite = (address) => 'yourlms://setup?site=' + encodeURIComponent(address);
const invalid = [
  'file:///tmp',
  'http://learn.example',
  'javascript:alert(1)',
  'yourlms://setup',
  'learn.example',
  'https://a:b@learn.example/',
  'https://learn.example@other.example/',
  home + '?x',
  home + '#x',
  home + '..',
  home + '%2e%2E',
  home + '%2Fetc',
  home + '%5C',
  home + '%252F',
  home + '\\other',
  home + '//other',
  'https://learn.example./',
  'https://leаrn.example/',
  'https://learn%2eexample/',
  'https://learn。example/',
  'http://localhost.example/',
  'http://127.1/',
  'https://localhost/',
  home + 'a'.repeat(2049),
  'https://127.0.0.1',
  'https://[::1]',
  'https://127.1',
  'https://bad..example',
  'https://xn--bcher-kva.example/',
  'https://learn.example:0443',
  'https://learn.example:70000',
  'https:///host',
  home + '%00',
  home + '%23',
  home + '%40',
  home + '%3F',
  home + '%FF',
  home + 'a\u202e',
  home + '%E2%80%AE',
  home + '%',
  home + '?',
  ' ' + home,
  home + '\n',
  home + 'é'.repeat(500),
];
const accepted = [
  home,
  'HTTPS://LEARN.EXAMPLE:443',
  'https://intranet',
  'https://[2001:db8::1]/',
  'https://learn.example:444/harbor',
];

function compare() {
  for (const value of [...invalid, ...accepted, null, 12, undefined]) {
    assert.equal(setupAddress(value), desktop(value), String(value));
  }
}
test('mobile and desktop agree on home addresses and malformed input', compare);
test('same contract using the WHATWG implementation bundled with Expo', () => {
  const require = createRequire(import.meta.url);
  const expo = createRequire(require.resolve('expo'));
  const previous = globalThis.URL;
  try {
    globalThis.URL = expo('whatwg-url-minimum').URL;
    compare();
  } finally {
    globalThis.URL = previous;
  }
});

test('setup and restore accept only LMS homes', () => {
  const origin = new URL(home).origin;
  for (const path of [
    '/invite/example',
    '/harbor/invite/example',
    '/harbor/%69nvite/example',
    '/harbor/café',
    '/harbor/my%20team',
    '/harbor/courses',
    '/auth',
    '/login',
    '/a--b',
  ]) {
    const address = origin + path;
    assert.equal(setupAddress(address), null, path);
    assert.equal(scanAddress(address), null, path);
    assert.equal(setupLink(invite(address)), null, path);
    assert.equal(restoreSite(JSON.stringify({ address })), null, path);
  }
});

test('the learner page of a site with one company is a home of its own', () => {
  const learner = 'https://learn.example/learner';
  assert.equal(scanAddress(learner), learner);
  const company = 'https://learn.example/harbor/learner';
  assert.equal(scanAddress(company), company);
  assert.equal(scanAddress('https://learn.example/courses/learner'), null);
  assert.equal(restoreSite(JSON.stringify({ address: learner })).address, learner);
  for (const path of ['/', '/courses', '?a=1']) {
    assert.equal(scanAddress(learner + path), null, path);
  }
});

test('camera accepts a strict invite or HTTPS home, launch only accepts an invite', () => {
  assert.equal(scanAddress(home), home);
  assert.equal(scanAddress(invite(home)), home);
  assert.equal(setupLink(home), null);
  assert.equal(setupLink('yourlms://setup?site=' + home), home);
  for (const bad of invalid) {
    assert.equal(scanAddress(bad), null, bad);
    assert.equal(scanAddress(invite(bad)), null, bad);
  }
});

test('no malformed or ambiguous invites', () => {
  const link = invite(home);
  for (const raw of [
    link + '&site=other',
    link + '#x',
    link + '&path=x',
    link.replace('setup', 'setup.evil'),
    'yourlms://setup?site=%FF',
    link + '%',
    'yourlms:setup?site=' + home,
    link + 'x'.repeat(8192),
    null,
  ]) {
    assert.equal(setupLink(raw), null);
  }
});

test('only the built-in origin opens directly, including on first use', () => {
  const work = 'https://learn.example/';
  for (const address of [scanAddress(home), setupLink(invite(home))]) {
    assert.equal(setupChoice(undefined, address, work), confirm);
    assert.equal(setupChoice(undefined, address, null), confirm);
    assert.equal(setupChoice(undefined, address, home + 'more'), 'open');
    assert.equal(setupChoice(home, address, work), 'keep');
  }
  assert.equal(setupChoice(home, work + 'team-1', work), 'open');
  assert.equal(setupChoice(home, null, work), 'keep');
  assert.equal(setupChoice(home, home + 'more', work), confirm);
  assert.equal(setupAddress(undefined), null);
  assert.equal(setupAddress('HTTPS://LEARN.EXAMPLE:443'), 'https://learn.example/');
});

test('Cancel keeps the current site and Open starts a trial without saving', () => {
  const initial = { site: { address: home }, opened: true };
  const address = 'https://other.example:8443/team-1';
  const pending = choose(initial, address, null);
  assert.equal(pending.pending, address);
  assert.equal(pending.site, initial.site);
  assert.deepEqual(decide(pending, false), initial);
  assert.deepEqual(decide(pending, true), {
    site: { address },
    opened: false,
    slot: 1,
    previous: { address: home },
  });
});

test('only a page load ends first-use recovery, even if branding arrives first', () => {
  const trial = choose({ site: null, opened: false }, home, home);
  const branded = update(trial, { address: home, name: 'Team' });
  assert.equal(branded.opened, false);
  const loaded = update(branded, { address: home }, true);
  assert.equal(loaded.opened, true);
  assert.equal(loaded.site.name, 'Team');
  assert.equal(update(loaded, { address: home }).opened, true);
  assert.equal(update(trial, { address: 'https://other.example/' }, true), trial);
});

test('setup and recovery use the phone copy and show the full address before opening', () => {
  const ui = readFileSync(new URL('../src/Screens.tsx', import.meta.url), 'utf8');
  assert.match(ui, /Scan the code in your LMS, or open the link they gave you[.]/);
  assert.doesNotMatch(ui, /invite/i);
  assert.match(ui, /Open this LMS[?]/);
  assert.match(ui, /[{]address[}]/);
  for (const label of ['Open', 'Cancel', 'Try again']) {
    assert.ok(ui.includes('label="' + label + '"'));
  }
});
