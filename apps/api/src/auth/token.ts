import {
  createRemoteJWKSet,
  errors,
  jwtVerify,
  type JWTHeaderParameters,
  type JWTPayload,
} from 'jose';
import { NewPersonBody } from '@open-lms/contracts';
import { groupClaims } from './group-claims.js';
import { acceptsGrant, agreedToWrites, assistantClient } from './assistant-grant.js';
import { ApiError } from '../errors.js';
import { type VerifierSettings } from './settings.js';

export interface TokenClaims {
  /** Set only by the assistant verifier from a signed, registered azp. */
  assistantClient?: 'claude' | 'chatgpt';
  /** Whether the person also agreed to changes by this assistant. Left out where none may write. */
  assistantWrites?: boolean;
  subject: string;
  email?: string;
  /** The person's name, only when it is one the LMS could store. */
  name?: string;
  /** Full Keycloak paths and provider-qualified SAML names. Absent means no memberships. */
  groups?: string[];
  /** True only when the identity provider says so; an unverified email never links a person. */
  emailVerified: boolean;
  /** The realm records the OTP form's successful execution in the access token. */
  otpVerified?: boolean;
  /** Set when another sign-in service, such as a school's, vouched for this session. */
  throughSchool?: true;
  /** Which service that was, by its alias on the sign-in server. */
  provider?: string;
  /** The realm says that it names such a service whenever there was one, so none means none. */
  serviceReported?: true;
  /** The id of the session on the sign-in server. */
  session?: string;
  /** When the person last proved who they are, in seconds. A renewed token keeps it. */
  authTime?: number;
}

export type VerifyToken = (token: string) => Promise<TokenClaims>;

// Only signatures made with a private key. A shared secret or `none` could be forged.
const ALGORITHMS = [
  'RS256',
  'RS384',
  'RS512',
  'PS256',
  'PS384',
  'PS512',
  'ES256',
  'ES384',
  'ES512',
  'EdDSA',
  'Ed25519',
];

// Everything jose raises about the token itself. Anything else means the keys were not reachable.
const TOKEN_FAULTS = [
  errors.JWTInvalid,
  errors.JWSInvalid,
  errors.JWTExpired,
  errors.JWTClaimValidationFailed,
  errors.JWSSignatureVerificationFailed,
  errors.JOSEAlgNotAllowed,
  errors.JOSENotSupported,
  errors.JWKSNoMatchingKey,
  errors.JWKSMultipleMatchingKeys,
];

// One message for every reason, so a caller learns nothing about why. The cause is logged.
const refused = (cause: unknown): ApiError =>
  new ApiError(
    'unauthenticated',
    'This sign-in is not valid or has ended. Sign in again.',
    undefined,
    {
      cause,
    },
  );

const unavailable = (cause: unknown): ApiError =>
  new ApiError(
    'auth_unavailable',
    'Sign-in is not available right now. Try again shortly.',
    undefined,
    {
      cause,
    },
  );

// An ID token is for the same client, so the audience alone cannot tell the two apart. Keycloak
// marks an access token in the payload; RFC 9068 marks it in the header. Unmarked is refused.
function isAccessToken(payload: JWTPayload, header: JWTHeaderParameters): boolean {
  const headerType = typeof header.typ === 'string' ? header.typ.toLowerCase() : '';
  return payload.typ === 'Bearer' || headerType === 'at+jwt' || headerType === 'application/at+jwt';
}

// The mapper on `lms-web` that copies Keycloak's note of which provider signed the person in.
const throughSchool = ({
  saml_idp: provider,
}: JWTPayload): Pick<TokenClaims, 'throughSchool' | 'provider'> =>
  typeof provider === 'string' && provider !== '' ? { throughSchool: true, provider } : {};

// A fixed claim beside that mapper. A realm or client without the mapper cannot be told from a
// person's own sign-in otherwise.
/**
 * The sign-in server has to have a last name, so a dash stands there for someone who gave only one
 * name (see one-name.js in its theme).
 */
const nameIn = ({ name }: JWTPayload): string | undefined => {
  const given = typeof name === 'string' ? name.replace(/\s-\s*$/, '') : name;
  return NewPersonBody.shape.displayName.safeParse(given).data ?? undefined;
};

const serviceReported = (payload: JWTPayload): Pick<TokenClaims, 'serviceReported'> =>
  payload.sign_in_service_reported === true ? { serviceReported: true } : {};

/** When the person last typed a password or code. Left out when the token does not say. */
const signedInAt = ({
  auth_time: authTime,
  sid: session,
}: JWTPayload): Pick<TokenClaims, 'authTime' | 'session'> => ({
  ...(typeof authTime === 'number' ? { authTime } : {}),
  ...(typeof session === 'string' && session !== '' ? { session } : {}),
});

/** Which assistant this is, and whether the person agreed to more than reading. */
const assistantOf = (
  payload: JWTPayload,
): Pick<TokenClaims, 'assistantClient' | 'assistantWrites'> => ({
  assistantClient: assistantClient(payload.azp),
  ...(agreedToWrites(payload) && { assistantWrites: true }),
});

function readClaims(payload: JWTPayload, { audience, assistant }: VerifierSettings): TokenClaims {
  if (!acceptsGrant(payload, audience, assistant)) {
    throw refused(new Error(`the token is not for ${audience}`));
  }
  if (typeof payload.sub !== 'string' || payload.sub === '') {
    throw refused(new Error('the token has no subject'));
  }
  const { email, email_verified: verified } = payload;
  const groups = groupClaims(payload);
  const name = nameIn(payload);
  return {
    subject: payload.sub,
    ...(assistant && assistantOf(payload)),
    ...(groups && { groups }),
    ...(name && { name }),
    email: typeof email === 'string' && email !== '' ? email : undefined,
    emailVerified: verified === true,
    otpVerified: Array.isArray(payload.amr) && payload.amr.includes('otp'),
    ...throughSchool(payload),
    ...serviceReported(payload),
    ...signedInAt(payload),
  };
}

export interface VerifierOptions {
  /** How long to wait before fetching the keys again for a key id we do not know. */
  cooldownMs?: number;
  /** How long to answer "unavailable" without trying again after the keys could not be fetched. */
  retryAfterMs?: number;
}

const RETRY_AFTER_MS = 10_000;

// While the sign-in server is down, requests are answered at once instead of each waiting on it.
function retryGate(retryAfterMs: number) {
  let failed: { reason: unknown; until: number } | undefined;
  return {
    check(): void {
      if (failed && Date.now() < failed.until) {
        throw unavailable(failed.reason);
      }
    },
    fail(reason: unknown): void {
      failed = { reason, until: Date.now() + retryAfterMs };
    },
  };
}

/** Checks access tokens against the identity provider's keys, fetched on first use. */
export function createTokenVerifier(
  settings: VerifierSettings,
  options: VerifierOptions = {},
): VerifyToken {
  const keys = createRemoteJWKSet(settings.jwksUrl, {
    timeoutDuration: 5000,
    cooldownDuration: options.cooldownMs ?? 30_000,
  });
  const gate = retryGate(options.retryAfterMs ?? RETRY_AFTER_MS);
  const check = async (token: string): Promise<TokenClaims> => {
    const { payload, protectedHeader } = await jwtVerify(token, keys, {
      issuer: settings.issuer,
      algorithms: ALGORITHMS,
      requiredClaims: ['exp', 'sub'],
      clockTolerance: 5,
    });
    if (!isAccessToken(payload, protectedHeader)) {
      throw refused(new Error('the token is not marked as an access token'));
    }
    return readClaims(payload, settings);
  };
  return async (token) => {
    gate.check();
    try {
      return await check(token);
    } catch (err) {
      if (err instanceof ApiError) {
        throw err;
      }
      if (TOKEN_FAULTS.some((fault) => err instanceof fault)) {
        throw refused(err);
      }
      gate.fail(err);
      throw unavailable(err);
    }
  };
}

/**
 * Loads the settings on the first token, so the server starts before the sign-in server does.
 * After a failed load it answers "unavailable" at once for `retryAfterMs`, then tries again.
 */
export function lazyVerifier(
  load: () => Promise<VerifierSettings>,
  retryAfterMs = RETRY_AFTER_MS,
): VerifyToken {
  let pending: Promise<VerifyToken> | undefined;
  const gate = retryGate(retryAfterMs);
  const start = (): Promise<VerifyToken> => {
    const loading = load().then((settings) => createTokenVerifier(settings, { retryAfterMs }));
    loading.catch((reason: unknown) => {
      if (pending === loading) {
        pending = undefined;
        gate.fail(reason);
      }
    });
    return loading;
  };
  return async (token) => {
    gate.check();
    pending ??= start();
    const verify = await pending.catch((reason: unknown) => {
      throw unavailable(reason);
    });
    return verify(token);
  };
}
