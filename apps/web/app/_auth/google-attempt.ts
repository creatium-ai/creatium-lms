import 'server-only';
import { InviteOpenParams } from '@open-lms/contracts';
import { z } from 'zod';
import { randomToken } from './oidc';
import { safeReturnTo } from './return-to';
import {
  cookieOptions,
  roomForAttempts,
  type CookieReader,
  type CookieWriter,
} from './token-cookies';

/** What this browser must bring back from Google. No page and no script can read it. */
const COOKIE = 'lms_google';
const PATH = '/auth/google';
const SECONDS = 600;
/** One for each tab somebody started in. */
const MAX_ATTEMPTS = 3;
const MAX_PAGE = 400;
const MAX_NAME = 120;

const page = (value: string): string => {
  const path = safeReturnTo(value);
  return path.length > MAX_PAGE ? '/' : path;
};
const Token = z.string().regex(/^[\w-]{43}$/);

// The cookie is not signed, so the pages in it are checked again when it comes back.
const Attempt = z.strictObject({
  state: Token,
  nonce: Token,
  verifier: Token,
  startedAt: z.int().nonnegative(),
  /** The page with the button. A cancelled sign-in goes back to it. */
  from: z.string().transform(page),
  returnTo: z.string().transform(page),
  signUp: z.literal(true).optional(),
  /** The token of the invite, for the button on its page. */
  invite: InviteOpenParams.shape.token.optional(),
  /** The company typed on the sign-up page before the button was pressed. */
  company: z.string().max(MAX_NAME).optional(),
});
export type GoogleAttempt = z.infer<typeof Attempt>;
const Attempts = z.array(Attempt).max(MAX_ATTEMPTS);

export interface Started {
  from: string;
  returnTo: string;
  signUp: boolean;
  invite: string;
  company: string;
}

export const newGoogleAttempt = ({
  from,
  returnTo,
  signUp,
  invite,
  company,
}: Started): GoogleAttempt => ({
  state: randomToken(),
  nonce: randomToken(),
  verifier: randomToken(),
  startedAt: Date.now(),
  from: page(from),
  returnTo: page(returnTo),
  ...(signUp ? { signUp } : {}),
  ...(invite ? { invite } : {}),
  ...(company ? { company: company.slice(0, MAX_NAME) } : {}),
});

const live = ({ startedAt }: GoogleAttempt): boolean => {
  const age = Date.now() - startedAt;
  return age >= 0 && age < SECONDS * 1000;
};

export function googleAttempts(jar: CookieReader): GoogleAttempt[] {
  try {
    const text = Buffer.from(jar.get(COOKIE)?.value ?? '', 'base64url').toString();
    return Attempts.parse(JSON.parse(text)).filter(live);
  } catch {
    return [];
  }
}

const pack = (attempts: GoogleAttempt[]): string =>
  Buffer.from(JSON.stringify(attempts)).toString('base64url');

/** Newest first. The oldest go when they do not all fit, since a browser drops a cookie too long. */
export function keepGoogleAttempts(
  jar: CookieWriter,
  attempts: GoogleAttempt[],
  tokens: CookieReader,
): void {
  const kept = attempts.slice(0, MAX_ATTEMPTS);
  if (!kept[0]) {
    jar.set(COOKIE, '', cookieOptions(PATH, 0));
    return;
  }
  const limit = roomForAttempts(tokens);
  while (pack(kept).length > limit && kept.length > 1) {
    kept.pop();
  }
  // Beside very long tokens even one may not fit. Keep the sign-in itself.
  const value =
    pack(kept).length > limit ? pack([{ ...kept[0], from: '/', returnTo: '/' }]) : pack(kept);
  jar.set(COOKIE, value, cookieOptions(PATH, SECONDS));
}
