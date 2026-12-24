import 'server-only';
import { COMPANY_HEADERS } from '@open-lms/contracts';
import { cookies, headers } from 'next/headers';
import { cookieOptions, type CookieReader, type CookieWriter } from '../_auth/token-cookies';

/** The LMS this browser last opened. Only a hint: the API checks who belongs to it every time. */
const OPEN_LMS_COOKIE = 'lms_company';
const YEAR_SECONDS = 31_536_000;
const ID = /^[\da-f-]{36}$/i;

export function openLmsIn(jar: CookieReader): string | undefined {
  const id = jar.get(OPEN_LMS_COOKIE)?.value;
  return id !== undefined && ID.test(id) ? id : undefined;
}

export function rememberLms(jar: CookieWriter, id: string): void {
  jar.set(OPEN_LMS_COOKIE, id, cookieOptions('/', YEAR_SECONDS));
}

export function forgetLms(jar: CookieWriter): void {
  jar.set(OPEN_LMS_COOKIE, '', cookieOptions('/', 0));
}

/** A page that names no real LMS is still a page that named one: refused, not ignored. */
function sentAs(header: string, id: string): string | undefined {
  if (ID.test(id)) {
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
