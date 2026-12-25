import { SignedResultClaims } from '@open-lms/contracts';
import { decodeJwt, errors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { LAUNCH_ALG, type LaunchKey } from './launch-keys.js';
import { type ResultSenders } from './result-senders.js';
import { resultUrlOf, type LaunchIds } from './result-url.js';

/** Never a launch packet's type, so no other token of the same key passes as a result. */
export const RESULT_TOKEN_TYPE = 'lms-result+jwt';
const CLOCK_SKEW_SECONDS = 60;
const MAX_LIFETIME_SECONDS = 900;

export interface ResultCheck {
  key: LaunchKey;
  senders: ResultSenders;
  launch: LaunchIds;
  now: Date;
}

export type ResultRefusal =
  | 'malformed'
  | 'unknown_sender'
  | 'bad_signature'
  | 'wrong_launch'
  | 'expired'
  | 'unknown_key'
  | 'keys_unavailable';

/** `origin` is the site that signed, for the caller to compare with what the launch opened. */
export type ResultVerdict =
  | { ok: true; origin: string; target: string; score: number | null; signedAt: Date }
  | { ok: false; reason: ResultRefusal };

function claimedOrigin(result: string): string | undefined {
  try {
    return decodeJwt(result).iss;
  } catch {
    return undefined;
  }
}

const FAULTS: readonly [new (...args: never[]) => Error, ResultRefusal][] = [
  [errors.JWSSignatureVerificationFailed, 'bad_signature'],
  // A sender that has just changed its key: ours is an older copy of its key set.
  [errors.JWKSNoMatchingKey, 'unknown_key'],
  [errors.JWKSMultipleMatchingKeys, 'bad_signature'],
  [errors.JOSEAlgNotAllowed, 'bad_signature'],
  [errors.JOSENotSupported, 'bad_signature'],
  [errors.JWTExpired, 'expired'],
  [errors.JWTClaimValidationFailed, 'wrong_launch'],
  [errors.JWSInvalid, 'malformed'],
  [errors.JWTInvalid, 'malformed'],
];

// Anything else is a key set that did not answer: the sender may try again.
const refusalOf = (err: unknown): ResultRefusal =>
  FAULTS.find(([type]) => err instanceof type)?.[1] ?? 'keys_unavailable';

const livesTooLong = ({ iat, exp }: JWTPayload): boolean =>
  (exp as number) - (iat as number) > MAX_LIFETIME_SECONDS;

function read(payload: JWTPayload, origin: string, launchId: string): ResultVerdict {
  if (payload.jti !== launchId) {
    return { ok: false, reason: 'wrong_launch' };
  }
  const claims = SignedResultClaims.safeParse(payload);
  if (!claims.success || livesTooLong(payload)) {
    return { ok: false, reason: 'malformed' };
  }
  const { tgt: target, score = null } = claims.data;
  return { ok: true, origin, target, score, signedAt: new Date((payload.iat as number) * 1000) };
}

/**
 * Checks a result as the contract says: signed by a site the install trusts, for this very launch,
 * a short while ago. A learner holds the packet but none of these keys, so cannot make one.
 */
export async function verifySignedResult(
  result: string,
  { key, senders, launch, now }: ResultCheck,
): Promise<ResultVerdict> {
  const origin = claimedOrigin(result);
  const keys: JWTVerifyGetKey | undefined = origin === undefined ? undefined : senders.get(origin);
  if (origin === undefined || !keys) {
    return { ok: false, reason: origin === undefined ? 'malformed' : 'unknown_sender' };
  }
  try {
    const { payload } = await jwtVerify(result, keys, {
      algorithms: [LAUNCH_ALG],
      typ: RESULT_TOKEN_TYPE,
      issuer: origin,
      audience: resultUrlOf(key, launch),
      requiredClaims: ['iat', 'exp', 'jti'],
      maxTokenAge: MAX_LIFETIME_SECONDS,
      clockTolerance: CLOCK_SKEW_SECONDS,
      currentDate: now,
    });
    return read(payload, origin, launch.launchId);
  } catch (err) {
    return { ok: false, reason: refusalOf(err) };
  }
}
