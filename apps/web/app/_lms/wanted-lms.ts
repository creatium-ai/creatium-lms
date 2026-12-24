import 'server-only';
import { CompanySignUpBody } from '@open-lms/contracts';
import { ATTEMPT_SECONDS } from '../_auth/attempt';
import { cookieOptions, type CookieReader, type CookieWriter } from '../_auth/token-cookies';
import { COMPANY_SIGN_UP_PATH } from '../admin/_entry/copy';

/**
 * The company someone with an account asked for on the sign-up page, kept while they sign in. Only
 * the right code on that page sets it, so a link from another site never makes a company.
 */
const COOKIE = 'lms_wanted';
const PATH = COMPANY_SIGN_UP_PATH;

export type WantedLms = Pick<CompanySignUpBody, 'name' | 'slug' | 'email'>;

export function keepWanted(jar: CookieWriter, { name, slug, email }: WantedLms): void {
  const value = Buffer.from(JSON.stringify({ name, slug, email })).toString('base64url');
  jar.set(COOKIE, value, cookieOptions(PATH, ATTEMPT_SECONDS));
}

export function wantedIn(jar: CookieReader): WantedLms | undefined {
  try {
    const text = Buffer.from(jar.get(COOKIE)?.value ?? '', 'base64url').toString();
    return CompanySignUpBody.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}

export const forgetWanted = (jar: CookieWriter): void => {
  jar.set(COOKIE, '', cookieOptions(PATH, 0));
};
