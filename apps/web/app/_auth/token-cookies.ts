import 'server-only';
import {
  ACCESS_TOKEN_COOKIE,
  readAccessToken,
  SECOND_PART,
  type CookieReader,
} from './access-cookie';
import type { Tokens } from './oidc';
import { usesHttps } from './settings';

export { ACCESS_TOKEN_COOKIE, readAccessToken, type CookieReader };

export const REFRESH_TOKEN_COOKIE = 'lms_refresh_token';
const PART_LENGTH = 3500;
const MAX_LENGTH = 7000;
const MAX_AUTH_VALUES = 7700;
// The access cookie goes a little before its token does, so the next request gets a new one.
const RENEW_EARLY_SECONDS = 30;

export interface CookieWriter {
  set: (name: string, value: string, options: CookieOptions) => unknown;
}
interface CookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax';
  path: string;
  maxAge?: number;
}

export const cookieOptions = (path: string, maxAge?: number): CookieOptions => ({
  httpOnly: true,
  secure: usesHttps(),
  sameSite: 'lax',
  path,
  ...(maxAge === undefined ? {} : { maxAge }),
});

/** Whether this browser has kept a sign-in. Only the API can say if it still works. */
export const holdsSignIn = (jar: CookieReader): boolean =>
  Boolean(readAccessToken(jar) || jar.get(REFRESH_TOKEN_COOKIE)?.value);

/** The /auth routes get the session cookies too. Leave room for names and attributes. */
export function roomForAttempts(jar: CookieReader): number {
  const access = readAccessToken(jar);
  const refresh = jar.get(REFRESH_TOKEN_COOKIE)?.value ?? '';
  // When renewal is due, another tab may already be getting a full set of tokens.
  const tokens = !access && refresh ? MAX_LENGTH : access.length + refresh.length;
  return Math.min(PART_LENGTH, MAX_AUTH_VALUES - Math.min(tokens, MAX_LENGTH));
}

/** Says so in the log when they do not fit, because the person only sees that sign-in failed. */
export function fitsInCookies({ access_token: access, refresh_token: refresh }: Tokens): boolean {
  const refreshLength = refresh?.length ?? 0;
  const fits = refreshLength <= PART_LENGTH && access.length + refreshLength <= MAX_LENGTH;
  if (!fits) {
    console.error('Sign-in failed: the token is too long for cookies. Is it full of groups?');
  }
  return fits;
}

/** The cookies to set for new tokens. An empty value means: remove it. */
export function tokenValues(tokens: Tokens): Record<string, string> {
  return {
    [ACCESS_TOKEN_COOKIE]: tokens.access_token.slice(0, PART_LENGTH),
    [SECOND_PART]: tokens.access_token.slice(PART_LENGTH),
    [REFRESH_TOKEN_COOKIE]: tokens.refresh_token ?? '',
  };
}

export function writeTokens(jar: CookieWriter, tokens: Tokens): void {
  const lifetime = tokens.expires_in;
  const accessAge = Math.floor(Math.max(lifetime - RENEW_EARLY_SECONDS, lifetime / 2));
  // Keycloak answers 0 for a refresh token without an end of its own.
  const refreshAge = tokens.refresh_expires_in || undefined;
  for (const [name, value] of Object.entries(tokenValues(tokens))) {
    const age = name === REFRESH_TOKEN_COOKIE ? refreshAge : accessAge;
    jar.set(name, value, cookieOptions('/', value === '' ? 0 : age));
  }
}

/** Lets in who came from another LMS. It ends with the browser, and is never renewed. */
export function writeVisit(jar: CookieWriter, token: string): void {
  clearTokens(jar);
  jar.set(ACCESS_TOKEN_COOKIE, token, cookieOptions('/'));
}

export function clearTokens(jar: CookieWriter): void {
  for (const name of [ACCESS_TOKEN_COOKIE, SECOND_PART, REFRESH_TOKEN_COOKIE]) {
    jar.set(name, '', cookieOptions('/', 0));
  }
}
