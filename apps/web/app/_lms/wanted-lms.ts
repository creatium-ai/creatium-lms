import 'server-only';
import { CompanySignUpBody } from '@open-lms/contracts';
import { z } from 'zod';
import { ATTEMPT_SECONDS } from '../_auth/attempt';
import { cookieOptions, type CookieReader, type CookieWriter } from '../_auth/token-cookies';
import { PROBLEMS, type Problem } from '../account/lms/copy';
import { COMPANY_SIGN_UP_PATH } from '../admin/_entry/copy';
import { NEW_LMS_PATH } from './paths';

/**
 * The company someone with an account asked for on the sign-up page, kept while they sign in. Only
 * the right code on that page sets it, so a link from another site never makes a company.
 */
const COOKIE = 'lms_wanted';
const PATH = COMPANY_SIGN_UP_PATH;
/** The same when it could not be made, for the "New LMS" page to go on from. */
const REFUSED_COOKIE = 'lms_refused';
const REFUSED_SECONDS = 300;
const REFUSED = 'refused';

export type WantedLms = Pick<CompanySignUpBody, 'name' | 'slug' | 'email'>;

const { name, slug } = CompanySignUpBody.shape;
const RefusedLms = z.object({
  name,
  slug,
  why: z.enum(Object.keys(PROBLEMS) as [Problem, ...Problem[]]),
});
/** What was typed, and why it was not made. */
export type RefusedLms = z.infer<typeof RefusedLms>;

const pack = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');

function unpack(jar: CookieReader, cookie: string): unknown {
  try {
    return JSON.parse(Buffer.from(jar.get(cookie)?.value ?? '', 'base64url').toString());
  } catch {
    return undefined;
  }
}

export function keepWanted(jar: CookieWriter, { name, slug, email }: WantedLms): void {
  jar.set(COOKIE, pack({ name, slug, email }), cookieOptions(PATH, ATTEMPT_SECONDS));
}

export const wantedIn = (jar: CookieReader): WantedLms | undefined =>
  CompanySignUpBody.safeParse(unpack(jar, COOKIE)).data;

export const forgetWanted = (jar: CookieWriter): void => {
  jar.set(COOKIE, '', cookieOptions(PATH, 0));
};

/** The page that shows what was refused. Without this in its address it starts empty. */
export const REFUSED_LMS_PATH = `${NEW_LMS_PATH}?${REFUSED}=1`;

export function keepRefused(jar: CookieWriter, refused: RefusedLms): void {
  jar.set(REFUSED_COOKIE, pack(refused), cookieOptions(NEW_LMS_PATH, REFUSED_SECONDS));
}

export const refusedIn = (
  jar: CookieReader,
  query: Record<string, unknown>,
): RefusedLms | undefined =>
  query[REFUSED] === '1' ? RefusedLms.safeParse(unpack(jar, REFUSED_COOKIE)).data : undefined;
