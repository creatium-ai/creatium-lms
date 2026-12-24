import 'server-only';
import { cookies } from 'next/headers';
import { accessTokenOf } from './access-cookie';
import { REFRESH_TOKEN_COOKIE, readAccessToken } from './token-cookies';

export { apiBaseUrl } from './api-address';

/**
 * The one place the web app learns who is signed in and where the API is.
 * The routes under `app/auth` set the token cookies, and `renew.ts` keeps them fresh.
 */
export { ACCESS_TOKEN_COOKIE } from './token-cookies';

/**
 * Where the browser goes to sign in (with `?returnTo=<path>`) and, with a POST, to sign out.
 */
export const SIGN_IN_PATH = '/auth/sign-in';
export const SIGN_OUT_PATH = '/auth/sign-out';

/** Settings the web app cannot run without in production. Every install must set them. */
export const REQUIRED_IN_PRODUCTION = ['API_BASE_URL', 'OIDC_ISSUER', 'LMS_WEB_URL'] as const;

/** The access token to send to the API, or null when nobody is signed in. */
export async function getAccessToken(): Promise<string | null> {
  return accessTokenOf(await cookies());
}

/** True when the person is still signed in, but Keycloak did not answer to renew their token. */
export async function isRenewalPending(): Promise<boolean> {
  const jar = await cookies();
  return readAccessToken(jar) === '' && Boolean(jar.get(REFRESH_TOKEN_COOKIE)?.value);
}
