import { describe, expect, it, vi } from 'vitest';
import { signUpLimits } from '../../company-sign-up/limits.js';
import { googleSignIn, type GoogleParts } from '../../google-sign-in/start.js';
import { MOST_STRANGERS } from '../attempts.js';
import { limitTries } from '../../move/from-new-lms.js';

// Anybody can send these, each from an address or for an email of its own. Every count is kept in
// memory, and looked through at each request.
const GOOGLE_TRIES = 1000;

const mail = () => {
  const limits = signUpLimits({ COMPANY_SIGN_UP_MAILS_PER_EMAIL: '1' });
  return (email: string) => limits.mail(email, email, vi.fn());
};
const google = () => {
  const env = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'hidden' };
  const parts = { webOrigin: 'https://learn.example.test', accounts: { proven: {} } };
  const made = googleSignIn(env, parts as unknown as GoogleParts, vi.fn());
  if (!made) {
    throw new Error('Google sign-in is off');
  }
  return made.limitAddress;
};

describe('what is counted for strangers', () => {
  it.each([
    ['looking up a company', 1, () => signUpLimits({ COMPANY_SIGN_UP_LOOKUPS_PER_IP: '1' }).lookup],
    ['a mail', 1, mail],
    ['signing in with Google', GOOGLE_TRIES, google],
    ['bringing a company in', 1, () => limitTries(1)],
  ])('%s: the oldest is let go when there are too many', (_what, tries, made) => {
    const take = made();
    const first = (): void => take('first');
    for (let used = 0; used < tries; used += 1) {
      first();
    }
    expect(first).toThrow();
    for (let other = 1; other < MOST_STRANGERS; other += 1) {
      take(`other-${other}`);
    }
    expect(first).toThrow();
    take('one-too-many');
    expect(first).not.toThrow();
  });
});
