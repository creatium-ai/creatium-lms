import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CompanySignInPass } from '@open-lms/contracts';
import { signInPass } from '../sign-in-pass.js';

const fixture = new URL(
  '../../../../../deploy/keycloak/email-code/sign-in-pass.properties',
  import.meta.url,
);
const vector = Object.fromEntries(
  readFileSync(fixture, 'utf8')
    .trim()
    .split(/\r?\n/)
    .map((line) => line.split('=')),
);
const settings = { realm: 'lms', clientSecret: vector.secret };
const now = (Number(vector.expires) - 60) * 1000 + 999;
const nonce = Buffer.from(vector.nonce, 'base64url');

it('matches the Keycloak verifier fixture, including the 60 second expiry', () => {
  expect(signInPass(settings, vector.userId, now, nonce)).toBe(vector.pass);
});

it('uses the exact client secret including leading and trailing spaces', () => {
  for (const clientSecret of ['a different test value', ' ' + vector.secret, vector.secret + ' ']) {
    const pass = signInPass({ ...settings, clientSecret }, vector.userId, now, nonce);
    expect(pass?.split('.').slice(0, 3)).toEqual(vector.pass.split('.').slice(0, 3));
    expect(pass).not.toBe(vector.pass);
  }
});

it('uses a fresh 16 byte nonce and encodes the user id as UTF-8', () => {
  const id = 'user/α.2';
  const first = CompanySignInPass.parse(signInPass(settings, id, now));
  const second = CompanySignInPass.parse(signInPass(settings, id, now));
  const [user, expiry, random] = first.split('.');
  expect(Buffer.from(user, 'base64url').toString()).toBe(id);
  expect(expiry).toBe(vector.expires);
  expect(Buffer.from(random, 'base64url')).toHaveLength(16);
  expect(random).not.toBe(second.split('.')[2]);
});

it.each([undefined, '', '   '])(
  'does not sign with an absent or blank secret (%s)',
  (clientSecret) => {
    expect(signInPass({ ...settings, clientSecret }, vector.userId)).toBeUndefined();
  },
);

it('never signs in the master realm or for an empty or excessively long id', () => {
  expect(signInPass({ ...settings, realm: 'master' }, vector.userId)).toBeUndefined();
  expect(signInPass(settings, '')).toBeUndefined();
  expect(signInPass(settings, 'a'.repeat(133))).toBeUndefined();
});
