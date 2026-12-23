import 'server-only';
import { z } from 'zod';
import { randomToken } from './oidc';
import { safeReturnTo } from './return-to';
import {
  cookieOptions,
  roomForAttempts,
  type CookieReader,
  type CookieWriter,
} from './token-cookies';

/** What this browser must bring back from Keycloak, kept in a cookie while the person signs in. */
export const ATTEMPT_COOKIE = 'lms_sign_in';
const ATTEMPT_PATH = '/auth';
export const ATTEMPT_SECONDS = 1800;
const MAX_ATTEMPTS = 5;
const MAX_PATH = 1000;

function wantedPage(value: string | null): string {
  const path = safeReturnTo(value);
  return path.length > MAX_PATH ? '/' : path;
}

// The cookie is not signed, so the page to return to is checked again when it comes back.
const Token = z.string().regex(/^[\w-]{1,128}$/);
const LegacyAttempt = z.strictObject({
  state: Token,
  verifier: Token,
  returnTo: z.string().transform(wantedPage),
});
const Attempt = LegacyAttempt.extend({ startedAt: z.int().nonnegative() });
// After a failure only the destination is needed. The old state cannot finish a second time.
const Retry = Attempt.pick({ startedAt: true, returnTo: true }).extend({ retry: Token });
const Entries = z.array(z.union([Attempt, Retry])).max(MAX_ATTEMPTS);
export type SignInAttempt = z.infer<typeof Attempt>;
export type Entry = z.infer<typeof Entries>[number];

export function newAttempt(wanted: string | null): SignInAttempt {
  return {
    state: randomToken(),
    verifier: randomToken(),
    returnTo: wantedPage(wanted),
    startedAt: Date.now(),
  };
}

function live(entry: Entry, now: number): boolean {
  const age = now - entry.startedAt;
  return age >= 0 && age < ATTEMPT_SECONDS * 1000;
}

export function unpackAttempts(value: string | undefined, allowLegacy = false): Entry[] {
  if (!value) {
    return [];
  }
  try {
    const decoded: unknown = JSON.parse(Buffer.from(value, 'base64url').toString());
    const now = Date.now();
    // Only a callback may finish an old cookie on its original browser lifetime. A new
    // sign-in must not carry it forward, since it has no start time.
    if (allowLegacy && !Array.isArray(decoded)) {
      return [{ ...LegacyAttempt.parse(decoded), startedAt: now }];
    }
    return Entries.parse(decoded).filter((entry) => live(entry, now));
  } catch {
    return [];
  }
}

/** Both the callback and the cookie must name just one attempt for this state. */
export function findAttempt(value: string | undefined, states: string[]) {
  const entries = unpackAttempts(value, true);
  const [attempt, other] = entries.filter(
    (entry): entry is SignInAttempt => 'state' in entry && entry.state === states[0],
  );
  return states.length === 1 && attempt && !other ? { attempt, entries } : null;
}

const pack = (entries: Entry[]): string =>
  Buffer.from(JSON.stringify(entries)).toString('base64url');

/** Newest first. Measure the encoded value, since five long paths won't fit in one cookie. */
export function writeAttempts(jar: CookieWriter, entries: Entry[], tokens: CookieReader): void {
  const now = Date.now();
  const kept = entries.filter((entry) => live(entry, now)).slice(0, MAX_ATTEMPTS);
  const newest = kept[0];
  if (!newest) {
    jar.set(ATTEMPT_COOKIE, '', cookieOptions(ATTEMPT_PATH, 0));
    return;
  }
  const limit = roomForAttempts(tokens);
  let value = pack(kept);
  while (value.length > limit && kept.length > 1) {
    kept.pop();
    value = pack(kept);
  }
  // With nearly 7 KB of tokens even one long path may not fit. Keep the sign-in itself.
  if (value.length > limit) {
    value = pack([{ ...newest, returnTo: '/' }]);
  }
  const age = Math.floor((now - newest.startedAt) / 1000);
  jar.set(ATTEMPT_COOKIE, value, cookieOptions(ATTEMPT_PATH, ATTEMPT_SECONDS - age));
}
