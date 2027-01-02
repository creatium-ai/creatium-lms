import { randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import { AGS_SCOPES, CLIENT_ASSERTION_TYPE, ID_TOKEN_ALGORITHM } from './vocabulary.js';

const ASSERTION_SECONDS = 60;

export interface TokenAsked {
  clientId: string;
  tokenUrl: string;
  privateKey: CryptoKey;
  kid: string;
  now: Date;
}

/** The form that asks the other LMS for leave to send scores, and nothing else. */
export async function scoreTokenForm(asked: TokenAsked): Promise<string> {
  const iat = Math.floor(asked.now.getTime() / 1000);
  const assertion = await new SignJWT({ jti: randomUUID() })
    .setProtectedHeader({ alg: ID_TOKEN_ALGORITHM, kid: asked.kid, typ: 'JWT' })
    .setIssuer(asked.clientId)
    .setSubject(asked.clientId)
    .setAudience(asked.tokenUrl)
    .setIssuedAt(iat)
    .setExpirationTime(iat + ASSERTION_SECONDS)
    .sign(asked.privateKey);
  return new URLSearchParams({
    grant_type: 'client_credentials',
    client_assertion_type: CLIENT_ASSERTION_TYPE,
    client_assertion: assertion,
    scope: AGS_SCOPES.score,
  }).toString();
}

/** The address of the scores of a column: `/scores` goes before the query, if there is one. */
export function scoresUrl(lineItem: string): string {
  const url = new URL(lineItem);
  url.pathname = `${url.pathname.replace(/\/$/, '')}/scores`;
  return url.href;
}

/** A finished course. Without a grade it says only that: no number is made up. */
export const finishedScore = (subject: string, percent: number | null, now: Date) => ({
  userId: subject,
  timestamp: now.toISOString(),
  activityProgress: 'Completed',
  gradingProgress: percent === null ? 'NotReady' : 'FullyGraded',
  ...(percent === null ? {} : { scoreGiven: percent, scoreMaximum: 100 }),
});
