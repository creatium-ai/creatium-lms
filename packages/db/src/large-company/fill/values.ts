import { sql, type SQL } from 'drizzle-orm';
import { type Company } from '../size.js';

// Everything here is written into the statement: it is a number or a word of this code, never
// something typed, and a parameter without a type of its own cannot be joined to a text.
export const word = (text: string): SQL => sql.raw(`'${text}'::text`);
export const whole = (value: number): SQL => sql.raw(String(Math.trunc(value)));

/** Numbers 1 to `count`, as `g`. */
export const upTo = (count: number): SQL => sql.raw(`generate_series(1, ${Math.trunc(count)}) g`);

/** The id of the nth row of a kind. Spread out, as the ids of a real install are. */
export const idOf = ({ key }: Company, kind: string, nth: SQL): SQL =>
  sql`md5(${word(`${key}:${kind}:`)} || (${nth})::text)::uuid`;

const BITS = 28;

/** From 0 up to, not including, 1: the same on every run for one purpose and one row. */
export const share = (purpose: string, row: SQL): SQL =>
  sql`(('x' || substr(md5(${word(`${purpose}:`)} || (${row})::text), 1, ${whole(BITS / 4)}))
    ::bit(${whole(BITS)})::int / ${whole(2 ** BITS)}.0)`;

/** A whole number from 1 to `count`. */
export const pick = (purpose: string, row: SQL, count: number): SQL =>
  sql`(1 + floor(${share(purpose, row)} * ${whole(count)}))::int`;

/** True for about `percent` in a hundred rows. */
export const chance = (purpose: string, row: SQL, percent: number): SQL =>
  sql`(${share(purpose, row)} * 100 < ${whole(percent)})`;

/** One of these words. */
export const oneOf = (words: readonly string[], nth: SQL): SQL =>
  sql`(array[${sql.join(words.map(word), sql`, `)}])[1 + (${nth}) % ${whole(words.length)}]`;

/** A moment between two others. */
export const between = (from: SQL, to: SQL, purpose: string, row: SQL): SQL =>
  sql`${from} + (${to} - ${from}) * ${share(purpose, row)}`;

export const days = (count: number): SQL => sql.raw(`interval '${Math.trunc(count)} days'`);
