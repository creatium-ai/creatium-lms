import 'server-only';
import type { NextResponse } from 'next/server';
import { usesHttps } from './settings';
import type { CookieReader } from './token-cookies';

/** As long as the API waits for the answer of the other LMS. */
const SECONDS = 600;
const STATE = /^[\w-]{43}$/;

export const isState = (value: unknown): value is string =>
  typeof value === 'string' && STATE.test(value);

/** One for each window, so that a second course does not undo the first. */
const nameOf = (state: string): string => `lms_from_other_${state.slice(0, 16)}`;

type Jar = Pick<NextResponse['cookies'], 'set'>;

/**
 * The other LMS sends the browser back with a form from its own site. Only a cookie that says
 * `none` comes along with that, and browsers want `secure` for it. A trial install on plain http
 * is on the same machine as what it is tried with, where `lax` does.
 */
const options = (maxAge: number) => ({
  httpOnly: true,
  secure: usesHttps(),
  sameSite: usesHttps() ? ('none' as const) : ('lax' as const),
  path: '/auth/lti',
  maxAge,
});

/** Only this browser can finish what it began, so nobody is let in as somebody else by a link. */
export function keepBrowserKey(jar: Jar, state: string, key: string): void {
  jar.set(nameOf(state), key, options(SECONDS));
}

export const browserKeyOf = (jar: CookieReader, state: string): string =>
  jar.get(nameOf(state))?.value ?? '';

export function dropBrowserKey(jar: Jar, state: string): void {
  jar.set(nameOf(state), '', options(0));
}
