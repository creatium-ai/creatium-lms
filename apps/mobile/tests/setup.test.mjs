import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { setupAddress as desktop } from '../../../packages/contracts/desktop.mjs';
import { accept, scanAddress, setupAddress, setupChoice, setupLink } from '../src/address.ts';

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
  home + 'café',
  home + 'my%20team',
  'https://learn.example:444/harbor',
];

function compare() {
  for (const value of [...invalid, ...accepted, null, 12, undefined]) {
    assert.equal(setupAddress(value), desktop(value), String(value));
  }
}
test('mobile setup matches the Node contract including all desktop provisioning cases', compare);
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

test('first use opens directly, missing or repeated links keep the saved LMS, changes ask', () => {
  assert.equal(setupChoice(undefined, home), 'open');
  assert.equal(setupChoice(undefined, null), 'keep');
  assert.equal(setupChoice(home, null), 'keep');
  assert.equal(setupChoice(home, home), 'keep');
  assert.equal(setupChoice(home, home + 'more'), 'confirm');
  assert.equal(setupChoice(home, 'https://other.example/'), 'confirm');
  assert.equal(setupAddress(undefined), null);
  assert.equal(setupAddress('HTTPS://LEARN.EXAMPLE:443'), 'https://learn.example/');
});

test('Cancel keeps the saved site and only Open replaces it', async () => {
  const next = 'https://other.example/east';
  assert.equal(await accept(invite(next), home, async () => false), undefined);
  assert.equal(await accept(invite(next), home, async (address) => address === next), next);
  assert.equal(await accept(invite(next), undefined, assert.fail), next);
  assert.equal(await accept(invite(home), home, assert.fail), undefined);
});
