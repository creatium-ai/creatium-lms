import 'server-only';
import { CompanySignUpBody, GoogleCompanyBody } from '@open-lms/contracts';
import { z } from 'zod';
import { cookieOptions, type CookieReader, type CookieWriter } from '../_auth/token-cookies';
import { COMPANY_SIGN_UP_PATH } from '../admin/_entry/copy';

/**
 * Google proved this address, and the company comes next. The ticket is signed by the API, which
 * reads the address from it. The email here is only shown.
 */
const COOKIE = 'lms_google_company';
/** As long as the ticket lasts. */
const SECONDS = 1800;
const QUERY = 'google';

/** Without this in its address the sign-up page starts empty. */
export const GOOGLE_COMPANY_PATH = `${COMPANY_SIGN_UP_PATH}?${QUERY}=1`;

const Kept = z.object({
  email: CompanySignUpBody.shape.email,
  ticket: GoogleCompanyBody.shape.ticket,
  name: z.string().max(120),
});
export type GoogleCompany = z.infer<typeof Kept>;

export function keepGoogleCompany(jar: CookieWriter, company: GoogleCompany): void {
  const value = Buffer.from(JSON.stringify(company)).toString('base64url');
  jar.set(COOKIE, value, cookieOptions(COMPANY_SIGN_UP_PATH, SECONDS));
}

export function googleCompanyIn(jar: CookieReader): GoogleCompany | undefined {
  try {
    const text = Buffer.from(jar.get(COOKIE)?.value ?? '', 'base64url').toString();
    return Kept.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}

export const forgetGoogleCompany = (jar: CookieWriter): void => {
  jar.set(COOKIE, '', cookieOptions(COMPANY_SIGN_UP_PATH, 0));
};

export const asksGoogleCompany = (query: Record<string, unknown>): boolean => query[QUERY] === '1';
