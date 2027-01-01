import { randomInt } from 'node:crypto';
import { sql } from 'drizzle-orm';

/** The same as in @open-lms/contracts; a test in the API compares them. */
export const JOIN_CODE_LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const JOIN_CODE_LENGTH = 8;

export interface JoinCodeRule {
  /** When it stops, as an ISO time. Null for never. */
  until: string | null;
  /** Shown on the page with all courses. Otherwise only the code finds the course. */
  listed: boolean;
}

/** Out of 800 billion, so two courses of a company never meet; an index would refuse the second. */
export const newJoinCode = (): string =>
  Array.from({ length: JOIN_CODE_LENGTH }, () =>
    JOIN_CODE_LETTERS.charAt(randomInt(JOIN_CODE_LETTERS.length)),
  ).join('');

/** Of the settings `s`: its code opens the course now. */
export const codeOpen = sql`(not s.enabled and s.join_code is not null
  and (s.join_code_until is null or s.join_code_until > now()))`;

export const isPast = (until: string | null): boolean =>
  until !== null && Date.parse(until) <= Date.now();

/** Two ways to write one moment are the same. */
export const sameTime = (one: string | null = null, other: string | null = null): boolean =>
  (one && Date.parse(one)) === (other && Date.parse(other));

export function sameRule(one?: JoinCodeRule, other?: JoinCodeRule): boolean {
  if (!one || !other) {
    return one === other;
  }
  return one.listed === other.listed && sameTime(one.until, other.until);
}
