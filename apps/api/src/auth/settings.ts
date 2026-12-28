import { jsonWithin } from '@open-lms/connectors/read-answer';
import { oidcDiscoveryUrl, validateIssuer, webAddress } from '../config.js';
import { SIGN_IN_ANSWER_BYTES } from '../http/limited-fetch.js';

type Env = Record<string, string | undefined>;

/**
 * Whether the operator requires two-step sign-in of every admin. Off until they ask for it: an
 * admin then turns it on for their own account. Once set, only `false` means off, so a typing
 * mistake never takes the code away from an install that asked for it.
 */
export function adminMfaRequired(env: Env): boolean {
  const { REQUIRE_ADMIN_MFA: flag } = env;
  return !!flag && flag !== 'false';
}

/** One line at start, so the log shows which of the two rules this install follows. */
export const adminMfaLine = (env: Env): string =>
  adminMfaRequired(env)
    ? 'Admins and auditors must use a one-time code, because REQUIRE_ADMIN_MFA is on.'
    : 'Nobody is asked for a one-time code, because REQUIRE_ADMIN_MFA is off.';

export interface VerifierSettings {
  assistant?: boolean;
  /** The issuer tokens carry: the address people's browsers use to sign in. */
  issuer: string;
  /** Where this server fetches the signing keys, which can be a private address. */
  jwksUrl: URL;
  /** The client, or API audience, that tokens must be for. */
  audience: string;
}

interface Settings {
  issuer?: string;
  audience: string;
  jwksUrl?: URL;
}

function readSettings(env: Env): Settings {
  const { OIDC_ISSUER: issuer, OIDC_AUDIENCE: audience, OIDC_JWKS_URL: keys } = env;
  const hasIssuer = issuer || oidcDiscoveryUrl(env);
  if (!hasIssuer || !audience?.trim()) {
    const missing = [
      hasIssuer ? '' : 'OIDC_ISSUER',
      audience?.trim() ? '' : 'OIDC_AUDIENCE',
    ].filter(Boolean);
    throw new Error(`Sign-in is not set up: set ${missing.join(' and ')}`);
  }
  if (issuer) {
    validateIssuer('OIDC_ISSUER', issuer);
  }
  return { issuer, audience, jwksUrl: keys ? webAddress('OIDC_JWKS_URL', keys) : undefined };
}

/** What is wrong with the sign-in settings, when that can be told without the network. */
export function signInProblem(env: Env): string | undefined {
  try {
    readSettings(env);
    return undefined;
  } catch (err) {
    return (err as Error).message;
  }
}

async function discoverKeys(issuer: string, fetchFn: typeof fetch): Promise<URL> {
  const url = oidcDiscoveryUrl({ OIDC_ISSUER: issuer })!;
  const signal = AbortSignal.timeout(5000);
  const res = await fetchFn(url, { signal });
  if (!res.ok) {
    throw new Error(`The sign-in discovery document returned ${res.status}`);
  }
  const limits = { most: SIGN_IN_ANSWER_BYTES, signal };
  const { jwks_uri: keys } = (await jsonWithin(res, limits)) as { jwks_uri?: unknown };
  if (typeof keys !== 'string') {
    throw new Error('The sign-in discovery document has no jwks_uri');
  }
  return webAddress('jwks_uri', keys);
}

/**
 * Only the key address may be discovered on first use. The issuer must already be pinned.
 */
export async function loadVerifierSettings(
  env: Env,
  fetchFn: typeof fetch = fetch,
): Promise<VerifierSettings> {
  const { issuer, audience, jwksUrl } = readSettings(env);
  if (!issuer) {
    throw new Error('Sign-in issuer has not been determined at startup');
  }
  return { issuer, audience, jwksUrl: jwksUrl ?? (await discoverKeys(issuer, fetchFn)) };
}
