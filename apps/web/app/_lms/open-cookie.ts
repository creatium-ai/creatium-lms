import type { CookieReader } from '../_auth/access-cookie';

// No `server-only` here: a handler under `pages/api` reads it too, and that does not load there.

/** The LMS this browser last opened. Only a hint: the API checks who belongs to it every time. */
export const OPEN_LMS_COOKIE = 'lms_company';
export const LMS_ID = /^[\da-f-]{36}$/i;

export function openLmsIn(jar: CookieReader): string | undefined {
  const id = jar.get(OPEN_LMS_COOKIE)?.value;
  return id !== undefined && LMS_ID.test(id) ? id : undefined;
}
