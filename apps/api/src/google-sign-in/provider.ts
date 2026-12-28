import { jsonWithin } from '@open-lms/connectors/read-answer';
import { type GoogleSignInBody } from '@open-lms/contracts';
import { createRemoteJWKSet, customFetch, errors, jwtVerify, type JWTPayload } from 'jose';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { limitedFetch, SIGN_IN_ANSWER_BYTES } from '../http/limited-fetch.js';
import { signInServerDown } from '../invites/refusals.js';
import { type GoogleSettings } from './settings.js';

/** Who Google says it is. Nothing else of its answer is kept. */
export interface GooglePerson {
  /** Google's `sub`: the same for good, whatever becomes of the address. */
  id: string;
  /** Verified by Google, in lower case. */
  email: string;
  /**
   * Google runs this mailbox, so whoever holds the account holds the address now. A Google account
   * made with an address from elsewhere was checked once, and the address may have a new owner.
   */
  runsMailbox: boolean;
  name?: string;
}

export type ReadPerson = (
  answer: Pick<GoogleSignInBody, 'code' | 'verifier' | 'nonce'>,
) => Promise<GooglePerson>;

const TIMEOUT_MS = 8000;
const GOOGLE_MAILBOX = /@(gmail|googlemail)\.com$/;

const Claims = z.object({
  sub: z.string().min(1).max(255),
  email: z.email().max(254).toLowerCase(),
  email_verified: z.literal(true),
  hd: z.string().min(1).optional(),
  name: z.string().optional(),
});

/** The same for every reason. Which one it was is in the log, without what Google sent. */
const refused = (reason: string): ApiError =>
  new ApiError('validation_failed', 'Google did not sign you in. Try again.', undefined, {
    cause: new Error(`google sign-in: ${reason}`),
  });

function personIn(payload: JWTPayload): GooglePerson {
  const claims = Claims.safeParse(payload);
  if (!claims.success) {
    throw refused('no verified email in the ID token');
  }
  const { sub, email, hd, name } = claims.data;
  return {
    id: sub,
    email,
    runsMailbox: hd !== undefined || GOOGLE_MAILBOX.test(email),
    ...(name ? { name } : {}),
  };
}

async function idTokenFor(
  settings: GoogleSettings,
  redirectUri: string,
  { code, verifier }: Pick<GoogleSignInBody, 'code' | 'verifier'>,
): Promise<string> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const response = await fetch(settings.tokenUrl, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: settings.clientId,
      client_secret: settings.clientSecret,
      redirect_uri: redirectUri,
      code,
      code_verifier: verifier,
    }),
    redirect: 'error',
    signal,
  }).catch(() => {
    throw signInServerDown();
  });
  if (response.status >= 500 || response.status === 429) {
    throw signInServerDown();
  }
  const limits = { most: SIGN_IN_ANSWER_BYTES, signal };
  const body = await jsonWithin(response, limits).catch(() => undefined);
  const read = z.object({ id_token: z.string() }).safeParse(body);
  if (!response.ok || !read.success) {
    const said = z.object({ error: z.string().regex(/^\w{1,40}$/) }).safeParse(body).data?.error;
    throw refused(`the code was answered with ${response.status} ${said ?? ''}`.trim());
  }
  return read.data.id_token;
}

/** Google's keys could not be read, which says nothing about the token. */
const NO_KEYS = ['ERR_JOSE_GENERIC', 'ERR_JWKS_TIMEOUT', 'ERR_JWKS_INVALID'];

/** Trades the one-time code for an ID token and checks it. Google's tokens end here. */
export function googlePerson(settings: GoogleSettings, redirectUri: string): ReadPerson {
  const keys = createRemoteJWKSet(new URL(settings.keysUrl), {
    timeoutDuration: 5000,
    [customFetch]: limitedFetch(fetch, SIGN_IN_ANSWER_BYTES),
  });
  return async ({ nonce, ...answer }) => {
    const token = await idTokenFor(settings, redirectUri, answer);
    const { payload } = await jwtVerify(token, keys, {
      issuer: settings.issuers,
      audience: settings.clientId,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'sub'],
      maxTokenAge: '10 minutes',
      clockTolerance: 30,
    }).catch((err: unknown) => {
      const wrong = err instanceof errors.JOSEError && !NO_KEYS.includes(err.code);
      throw wrong ? refused(err.code) : signInServerDown();
    });
    if (payload.nonce !== nonce) {
      throw refused('the nonce is another one');
    }
    return personIn(payload);
  };
}
