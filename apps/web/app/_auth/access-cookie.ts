// No `server-only` here: the handlers under `pages/api` read it too, and that does not load there.

export const ACCESS_TOKEN_COOKIE = 'lms_access_token';
// A browser drops a cookie over 4096 bytes without a word, and someone in many groups has a
// longer token than that. All of it has to fit the 8 KB header line common proxies allow.
export const SECOND_PART = `${ACCESS_TOKEN_COOKIE}.1`;

// RFC 6750 b64token: anything else could not be a bearer token, and must not reach a header.
const BEARER_TOKEN = /^[A-Za-z0-9._~+/-]+=*$/;

/** What both `cookies()` and a request's or response's `cookies` can do. */
export interface CookieReader {
  get: (name: string) => { value: string } | undefined;
}

export const readAccessToken = (jar: CookieReader): string =>
  (jar.get(ACCESS_TOKEN_COOKIE)?.value ?? '') + (jar.get(SECOND_PART)?.value ?? '');

/** The access token to send to the API, or null when these cookies hold none. */
export function accessTokenOf(jar: CookieReader): string | null {
  const value = readAccessToken(jar);
  return BEARER_TOKEN.test(value) ? value : null;
}
