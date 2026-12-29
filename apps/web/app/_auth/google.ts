import 'server-only';
import type { GoogleSignInStatus } from '@open-lms/contracts';
import { createHash } from 'node:crypto';
import { readGoogle } from '../_api/google-sign-in';
import type { GoogleAttempt } from './google-attempt';
import { keptSignInWays } from './kept-sign-in-ways';
import type { SignInWays } from './sign-in-ways';

const KEEP_MS = 60_000;
/** Registered with Google, letter for letter. The API sends the same one. */
export const GOOGLE_CALLBACK_PATH = '/auth/google/callback';

let kept: { google: Promise<GoogleSignInStatus | null>; until: number } | null = null;

/** Asked for at most once a minute, as the other ways to sign in are. */
export function keptGoogle(): Promise<GoogleSignInStatus | null> {
  const now = Date.now();
  if (kept === null || now >= kept.until) {
    kept = { google: readGoogle(), until: now + KEEP_MS };
  }
  return kept.google;
}

/** An install can have set up Google in Keycloak itself. That button stays, and stays the only one. */
const roomFor = (ways: SignInWays): boolean =>
  ways.kind === 'known' &&
  ways.signInPass === true &&
  ways.providers.every(({ alias }) => alias !== 'google');

/** Whether to show "Continue with Google". */
export async function offersGoogle(): Promise<boolean> {
  const [google, ways] = await Promise.all([keptGoogle(), keptSignInWays()]);
  return google !== null && roomFor(ways);
}

export function googleUrl(
  { clientId, authorizeUrl }: GoogleSignInStatus,
  webUrl: string,
  { state, nonce, verifier }: Pick<GoogleAttempt, 'state' | 'nonce' | 'verifier'>,
): string {
  const url = new URL(authorizeUrl);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: webUrl + GOOGLE_CALLBACK_PATH,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    // Someone with several Google accounts chooses which one, each time.
    prompt: 'select_account',
  }).toString();
  return url.href;
}
