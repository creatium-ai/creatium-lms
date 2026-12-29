import { ilike, sql, type SQL, type SQLWrapper } from 'drizzle-orm';

// Letters with a stroke, and the i without a dot, are not a letter and an accent in Unicode.
const WHOLE = 'øØłŁđĐı';
const PLAIN = 'oOlLdDi';
const ACCENTS = String.raw`\u0300-\u036f`;
/**
 * The signs for vowels in Hebrew and Arabic, which most people leave out as they type. Not every
 * mark of Unicode: those of Hindi and Thai are letters of a word, and it means another without them.
 */
export const VOWEL_SIGNS = String.raw`\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e4\u06e7\u06e8\u06ea-\u06ed`;

const whole = new RegExp(`[${WHOLE}]`, 'gu');

/** `text` without its accents, and `more`, as `withoutAccents` has the database write a column. */
export const plainText = (text: string, more = ''): string =>
  text
    .normalize('NFD')
    .replace(new RegExp(`[${ACCENTS}${more}]`, 'gu'), '')
    .replace(whole, (letter) => PLAIN[WHOLE.indexOf(letter)]);

/**
 * A column without its accents. The index `users_search` is built on exactly this, so every part is
 * written out: a parameter in it, or another spelling, and Postgres reads the whole table instead.
 */
export const withoutAccents = (column: SQLWrapper, more = ''): SQL =>
  sql`translate(regexp_replace(normalize(${column}, NFD), ${sql.raw(`'[${ACCENTS}${more}]', '', 'g'), '${WHOLE}', '${PLAIN}'`)})`;

/**
 * Whether `column` has what a person typed anywhere in it, whatever the case or the accents of
 * either: "zoe" finds Zoë, and "zoë" finds Zoe. `%`, `_` and `\` are looked for as they are.
 */
export const hasText = (column: SQLWrapper, typed: string): SQL =>
  ilike(withoutAccents(column), `%${plainText(typed).replace(/[\\%_]/g, String.raw`\$&`)}%`);
