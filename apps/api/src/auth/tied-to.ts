import { type OwnAccounts } from '../invites/accounts.js';
import { AccountsFault } from '../sign-in-accounts/fault.js';
import { ApiError } from '../errors.js';
import { type TokenClaims } from './token.js';

/**
 * Who else can sign the account in, by the sign-in server's own records and not by the token: a
 * company that signed someone in once can have them choose a password, and a directory is never
 * named in a token at all. Undefined when this install cannot tell.
 */
export type TiedTo = (claims: TokenClaims) => Promise<string[] | undefined>;

export const cannotTell: TiedTo = () => Promise.resolve(undefined);

const KEPT_MS = 5 * 60_000;
const MOST_KEPT = 10_000;

const unavailable = (cause: unknown): ApiError =>
  new ApiError(
    'auth_unavailable',
    'Sign-in is not available right now. Try again shortly.',
    undefined,
    { cause },
  );

/**
 * Asks once for each sign-in and keeps the answer for a few minutes. Kept by the sign-in and not
 * by the account: a link made after an answer was kept has to count at the next sign-in.
 */
export function askTiedTo(own: OwnAccounts | undefined, now = Date.now): TiedTo {
  if (!own) {
    return cannotTell;
  }
  const kept = new Map<string, { until: number; answer: Promise<string[] | undefined> }>();
  const ask = (subject: string) =>
    own.tiedTo(subject).catch((error: unknown) => {
      throw error instanceof AccountsFault ? unavailable(error) : error;
    });
  return ({ subject, session, authTime }) => {
    if (session === undefined || authTime === undefined) {
      return ask(subject);
    }
    const key = JSON.stringify([subject, session, authTime]);
    const found = kept.get(key);
    if (found && now() < found.until) {
      return found.answer;
    }
    if (kept.size >= MOST_KEPT) {
      kept.clear();
    }
    const answer = ask(subject);
    kept.set(key, { until: now() + KEPT_MS, answer });
    answer.catch(() => kept.delete(key));
    return answer;
  };
}
