import { ilike, sql, type SQL, type SQLWrapper } from 'drizzle-orm';

// Letters with a stroke, and the i without a dot, are not a letter and an accent in Unicode.
const WHOLE = 'øØłŁđĐı';
const PLAIN = 'oOlLdDi';
const ACCENTS = String.raw`[\u0300-\u036f]`;

const every = new RegExp(ACCENTS, 'gu');
const whole = new RegExp(`[${WHOLE}]`, 'gu');

/** `text` without its accents, as `withoutAccents` has the database write a column. */
export const plainText = (text: string): string =>
  text
    .normalize('NFD')
    .replace(every, '')
    .replace(whole, (letter) => PLAIN[WHOLE.indexOf(letter)]);

/**
 * A column without its accents. The index `users_search` is built on exactly this, so every part is
 * written out: a parameter in it, or another spelling, and Postgres reads the whole table instead.
 */
export const withoutAccents = (column: SQLWrapper): SQL =>
  sql`translate(regexp_replace(normalize(${column}, NFD), ${sql.raw(`'${ACCENTS}', '', 'g'), '${WHOLE}', '${PLAIN}'`)})`;

/**
 * Whether `column` has what a person typed anywhere in it, whatever the case or the accents of
 * either: "zoe" finds Zoë, and "zoë" finds Zoe. `%`, `_` and `\` are looked for as they are.
 */
export const hasText = (column: SQLWrapper, typed: string): SQL =>
  ilike(withoutAccents(column), `%${plainText(typed).replace(/[\\%_]/g, String.raw`\$&`)}%`);
