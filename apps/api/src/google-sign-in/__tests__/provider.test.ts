import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ApiError } from '../../errors.js';
import { googlePerson } from '../provider.js';
import { googleSettings } from '../settings.js';
import { FAKE_CLIENT, startFakeGoogle, type FakeGoogle } from './fake-google.js';

const RETURN = 'https://learn.example.test/auth/google/callback';
const sent = { code: 'one-time', verifier: 'v'.repeat(43), nonce: 'n'.repeat(43) };
const right = { sub: '1001', email: 'Kim-Test@Gmail.com', email_verified: true, nonce: sent.nonce };
let google: FakeGoogle;

beforeEach(async () => {
  google = await startFakeGoogle();
  google.claims = right;
});
afterEach(() => google.close());

function ask() {
  const read = googleSettings({
    NODE_ENV: 'test',
    GOOGLE_CLIENT_ID: FAKE_CLIENT.id,
    GOOGLE_CLIENT_SECRET: FAKE_CLIENT.secret,
    GOOGLE_TEST_PROVIDER: google.origin,
  });
  if (!read.on) {
    throw new Error('Google should be on');
  }
  return googlePerson(read.settings, RETURN)(sent);
}
const refusal = async (): Promise<ApiError> =>
  ask().then(
    () => Promise.reject(new Error('it was let in')),
    (err: ApiError) => err,
  );

describe('who Google says it is', () => {
  it('is read from the ID token, and nothing else is kept', async () => {
    google.claims = { ...right, name: 'Kim Ash', picture: 'https://example.test/kim.png' };
    expect(await ask()).toEqual({
      id: '1001',
      email: 'kim-test@gmail.com',
      runsMailbox: true,
      name: 'Kim Ash',
    });
    expect(google.asked).toEqual([
      {
        grant_type: 'authorization_code',
        client_id: FAKE_CLIENT.id,
        client_secret: FAKE_CLIENT.secret,
        redirect_uri: RETURN,
        code: sent.code,
        code_verifier: sent.verifier,
      },
    ]);
  });

  it.each([
    ['kim@example.test', undefined, false],
    ['kim@example.test', 'example.test', true],
    ['kim@googlemail.com', undefined, true],
    ['kim-test@gmail.com.example.test', undefined, false],
    ['kim@notgmail.com', undefined, false],
  ])('%s with the domain %s: Google runs the mailbox is %s', async (email, hd, runsMailbox) => {
    google.claims = { ...right, email, hd };
    expect(await ask()).toMatchObject({ email, runsMailbox });
  });

  it.each([
    ['an address that is not verified', { email_verified: false }],
    ['a word in place of the yes', { email_verified: 'true' }],
    ['no word on the address', { email_verified: undefined }],
    ['no address', { email: undefined }],
    ['another nonce', { nonce: 'x'.repeat(43) }],
    ['no nonce', { nonce: undefined }],
    ['a token for another app', { aud: 'other.example.test' }],
    ['a token from somebody else', { iss: 'https://accounts.example.test' }],
    ['a token that is over', { exp: Math.floor(Date.now() / 1000) - 60 }],
    ['an old token', { iat: Math.floor(Date.now() / 1000) - 3000 }],
    ['no id', { sub: undefined }],
  ])('is refused with %s', async (_with, claims) => {
    google.claims = { ...right, ...claims };
    expect(await refusal()).toMatchObject({ code: 'validation_failed' });
  });

  it('is refused with a signature that is not Google’s', async () => {
    google.strangeKey = true;
    expect(await refusal()).toMatchObject({ code: 'validation_failed' });
  });

  it.each([
    [400, 'validation_failed'],
    [401, 'validation_failed'],
    [429, 'auth_unavailable'],
    [500, 'auth_unavailable'],
  ])('a %s from Google is answered as %s', async (status, code) => {
    google.failing = status;
    const err = await refusal();
    expect(err).toMatchObject({ code });
    expect(JSON.stringify([err.message, String(err.cause)])).not.toContain(FAKE_CLIENT.secret);
  });

  it.each([404, 503])('says so when the keys are answered with a %s', async (status) => {
    google.failingKeys = status;
    expect(await refusal()).toMatchObject({ code: 'auth_unavailable' });
  });

  it('says so when Google does not answer', async () => {
    await google.close();
    expect(await refusal()).toMatchObject({ code: 'auth_unavailable' });
  });
});
