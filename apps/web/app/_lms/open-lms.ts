import 'server-only';
import { COMPANY_HEADERS } from '@open-lms/contracts';
import { cookies, headers } from 'next/headers';
import { cookieOptions, type CookieWriter } from '../_auth/token-cookies';
import { LMS_ID, OPEN_LMS_COOKIE, openLmsIn } from './open-cookie';

const YEAR_SECONDS = 31_536_000;

export function rememberLms(jar: CookieWriter, id: string): void {
  jar.set(OPEN_LMS_COOKIE, id, cookieOptions('/', YEAR_SECONDS));
}

export function forgetLms(jar: CookieWriter): void {
  jar.set(OPEN_LMS_COOKIE, '', cookieOptions('/', 0));
}

/**
 * Whether this browser had another LMS open than the one the API answers for. That one was left,
 * closed or is out of reach, and the person must be told before they see this one.
 */
export async function lostOpenLms(answered: string): Promise<boolean> {
  const last = openLmsIn(await cookies());
  return last !== undefined && last.toLowerCase() !== answered.toLowerCase();
}

/** A page that names no real LMS is still a page that named one: refused, not ignored. */
function sentAs(header: string, id: string): string | undefined {
  if (LMS_ID.test(id)) {
    return id;
  }
  return header === COMPANY_HEADERS.page ? 'none' : undefined;
}

/**
 * What to tell the API about companies: the LMS opened last, and the one the asking page was made
 * for. The page says so itself (`LmsTab`), and the API refuses when they are not the same.
 */
export async function companyHeaders(): Promise<Record<string, string>> {
  const [jar, given] = await Promise.all([cookies(), headers()]);
  const said = {
    [COMPANY_HEADERS.open]: jar.get(OPEN_LMS_COOKIE)?.value,
    [COMPANY_HEADERS.page]: given.get(COMPANY_HEADERS.page),
  };
  return Object.fromEntries(
    Object.entries(said).flatMap(([name, id]) => {
      const sent = id ? sentAs(name, id) : undefined;
      return sent === undefined ? [] : [[name, sent]];
    }),
  );
}
