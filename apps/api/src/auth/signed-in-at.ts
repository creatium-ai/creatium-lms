import { FRESH_SIGN_IN_SECONDS } from '@open-lms/contracts';
import { type Principal } from './principal.js';
import { type TokenClaims } from './token.js';

/** The sign-in behind one request: whose account it was, and when they proved it. */
export interface SignInMoment {
  subject: string;
  /** In milliseconds. Missing when the sign-in server did not say. */
  at?: number;
  /** Only once the sign-in server has verified it. */
  email?: string;
  /** Whether this sign-in proved a one-time code. */
  otp: boolean;
  /** Whether it is good for every LMS of the account, and not for one company's only. */
  every: boolean;
}

// Kept beside the principal, not in it: nothing that shows or logs a person then holds it.
const moments = new WeakMap<Principal, SignInMoment>();

export function keepSignIn(principal: Principal, claims: TokenClaims, every: boolean): Principal {
  const { subject, authTime, email, emailVerified, otpVerified } = claims;
  moments.set(principal, {
    subject,
    otp: otpVerified === true,
    every,
    ...(authTime === undefined ? {} : { at: authTime * 1000 }),
    ...(emailVerified && email ? { email } : {}),
  });
  return principal;
}

export const signInOf = (principal: Principal): SignInMoment | undefined => moments.get(principal);

/** Never in the future: the sign-in server's clock may be ahead of ours. */
export const pastTime = (seconds: number | undefined): Date | undefined =>
  seconds === undefined ? undefined : new Date(Math.min(seconds * 1000, Date.now()));

// The same leeway as for a token's own times: the two servers' clocks differ a little.
const CLOCK_MS = 5000;

/** True for a few minutes after the person signed in. A renewed token keeps the first time. */
export function isFresh(moment: SignInMoment | undefined, now: number): boolean {
  if (moment?.at === undefined) {
    return false;
  }
  const age = now - moment.at;
  return age >= -CLOCK_MS && age < FRESH_SIGN_IN_SECONDS * 1000;
}
