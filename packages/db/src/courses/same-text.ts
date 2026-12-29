import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';

/** A name as it is stored, as `oneSpelling` of @open-lms/contracts; a test in the API compares them. */
export const oneSpelling = (text: string): string =>
  text.normalize('NFC').replace(/\s+/g, ' ').trim();

/**
 * What a name is compared by. Letter case, the number and kind of spaces, and how an accent is
 * stored tell no two apart: people do not see them either.
 */
export const sameText = (text: string): string => oneSpelling(text).toLowerCase();

// What JavaScript takes for a space, as Postgres goes by the language of the server.
const SPACES = String.raw`[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+`;

/** Whether a column reads as `text`, whatever the letter case: `sameText` in the database. */
export const readsAs = (column: SQLWrapper, text: string): SQL =>
  sql`lower(regexp_replace(normalize(${column}, NFC), ${SPACES}, ' ', 'g')) = lower(${oneSpelling(text)})`;
