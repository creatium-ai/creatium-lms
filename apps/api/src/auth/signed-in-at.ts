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
  /** The service that vouched for it, when it was another one. */
  provider?: string;
}

// Kept beside the principal, not in it: nothing that shows or logs a person then holds it.
const moments = new WeakMap<Principal, SignInMoment>();

export function keepSignIn(principal: Principal, claims: TokenClaims): Principal {
  const { subject, authTime, email, emailVerified, otpVerified, provider } = claims;
  moments.set(principal, {
    subject,
    otp: otpVerified === true,
    ...(authTime === undefined ? {} : { at: authTime * 1000 }),
    ...(emailVerified && email ? { email } : {}),
    ...(provider ? { provider } : {}),
  });
  return principal;
}

export const signInOf = (principal: Principal): SignInMoment | undefined => moments.get(principal);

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
